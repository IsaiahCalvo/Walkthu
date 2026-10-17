const { createLocalFeaturePort } = require('./local-feature-port');
const { resolveReadbackProfile } = require('./readback-profile');
const WIDTH = 160, HEIGHT = 120, INTERVAL_MS = 125, SUMMARY_MS = 1000;
let nextEpoch = 0;
const finite = value => typeof value === 'number' && Number.isFinite(value);

function ownLocalProcessingDeclaration(value) {
  // Optional caller source identity is not an attestation of runtime processing.
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Object.getOwnPropertySymbols(value).length) return null;
    const fields = Object.getOwnPropertyDescriptors(value);
    if (Object.keys(fields).length !== 2 || !fields.protocol || !fields.processingImplementationSha256 ||
        !('value' in fields.protocol) || !('value' in fields.processingImplementationSha256) ||
        fields.protocol.value !== 'walkthu-go-declared-processing-source/v1' ||
        typeof fields.processingImplementationSha256.value !== 'string' || !/^[0-9a-f]{64}$/.test(fields.processingImplementationSha256.value)) return null;
    return Object.freeze({ protocol: fields.protocol.value,
      processingImplementationSha256: fields.processingImplementationSha256.value,
      authority: 'caller-declared-source-not-runtime-attestation' });
  } catch { return null; }
}

function createPixelRenderer(gl, cameraTexture, readbackProfile) {
  const { width: WIDTH, height: HEIGHT } = resolveReadbackProfile(readbackProfile);
  const resources = [];
  const own = (kind, value) => { if (value == null) throw Error('missing-gl-resource'); resources.push([kind, value]); return value; };
  const dispose = () => { for (const [kind, value] of resources.splice(0).reverse()) { try { gl[`delete${kind}`](value); } catch {} } };
  try {
    const vertex = own('Shader', gl.createShader(gl.VERTEX_SHADER));
    gl.shaderSource(vertex, 'attribute vec2 position; varying vec2 uv; void main(){uv=(position+1.0)*0.5; gl_Position=vec4(position,0.,1.);}');
    gl.compileShader(vertex);
    if (!gl.getShaderParameter(vertex, gl.COMPILE_STATUS)) throw Error('vertex-shader-unavailable');
    const fragment = own('Shader', gl.createShader(gl.FRAGMENT_SHADER));
    gl.shaderSource(fragment, 'precision mediump float; uniform sampler2D camera; varying vec2 uv; void main(){gl_FragColor=texture2D(camera,uv);}');
    gl.compileShader(fragment);
    if (!gl.getShaderParameter(fragment, gl.COMPILE_STATUS)) throw Error('fragment-shader-unavailable');
    const program = own('Program', gl.createProgram()); gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('program-link-unavailable');
    const buffer = own('Buffer', gl.createBuffer()); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const target = own('Texture', gl.createTexture()); gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, WIDTH, HEIGHT, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const framebuffer = own('Framebuffer', gl.createFramebuffer()); gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('framebuffer-incomplete');
    const position = gl.getAttribLocation(program, 'position'), sampler = gl.getUniformLocation(program, 'camera');
    if (position < 0 || sampler == null) throw Error('shader-binding-unavailable');
    return { dispose, read() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer); gl.viewport(0, 0, WIDTH, HEIGHT); gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cameraTexture); gl.uniform1i(sampler, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.flush();
      const bottomUp = new Uint8Array(WIDTH * HEIGHT * 4);
      gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, bottomUp);
      const error = gl.getError(); if (error !== gl.NO_ERROR) throw Error('gl-read-error');
      const topDown = new Uint8Array(bottomUp.length), row = WIDTH * 4;
      for (let y = 0; y < HEIGHT; y++) topDown.set(bottomUp.subarray(y * row, (y + 1) * row), (HEIGHT - 1 - y) * row);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.endFrameEXP();
      return topDown;
    } };
  } catch (error) { dispose(); throw error; }
}

/** The recording summary never contains pixels/features. An explicitly injected
 * local sink may receive bounded volatile software observations before summary. */
function createCameraObservationPipeline({ gl, createCameraTextureAsync, destroyCameraTextureAsync,
  Tracker, ObservationAdapter, onLocalFeatures, onLocalSourceRetired, localProcessingDeclaration, readbackProfile, sessionKey, nowPerformance, nowSessionMs, onSummary, onFailure = () => {},
  schedule = (callback, delay) => setTimeout(callback, delay), cancel = timer => clearTimeout(timer) }) {
  if (typeof sessionKey !== 'string' || !sessionKey.trim() || typeof Tracker !== 'function') throw TypeError('Explicit camera session and tracker required');
  const { width: WIDTH, height: HEIGHT, pixelTransformId: LOCAL_PIXEL_TRANSFORM } = resolveReadbackProfile(readbackProfile);
  const epoch = `${sessionKey}:camera-observation-${++nextEpoch}`;
  const localFeatureSource = Object.freeze({ protocol: 'walkthu-go-local-feature-source/v1',
    epoch, imageFrameId: `${epoch}:gl-output-pixel-frame`, pixelTransformId: LOCAL_PIXEL_TRANSFORM,
    width: WIDTH, height: HEIGHT, captureClock: null, nativeFrameId: null,
    sourceQualified: false, availability: 'construction-scope-not-camera-readiness',
    processingDeclaration: ownLocalProcessingDeclaration(localProcessingDeclaration) });
  const tracker = new Tracker();
  let disposed = false, started = false, texture = null, renderer = null, timer = null;
  let ordinal = 0, lastSummary = -Infinity, ticking = false, localFeatures = null;
  if (typeof onLocalFeatures === 'function') {
    try { localFeatures = createLocalFeaturePort({ epoch, ObservationAdapter, onFeatures: onLocalFeatures, readbackProfile }); } catch { /* Optional consumer failure cannot stop observation recording. */ }
  }
  let statesSinceSummary = { unknown: 0, seeded: 0, tracked: 0 };
  const releaseTexture = value => { try { Promise.resolve(destroyCameraTextureAsync(value)).catch(() => {}); } catch {} };
  function dispose(reason = 'camera-observation-disposed') {
    if (disposed) return;
    disposed = true;
    // Withdraw the optional local authority before tracker/GL/native teardown,
    // including failures initiated inside this pipeline rather than React.
    try {
      const result = onLocalSourceRetired?.(reason);
      if (result !== undefined) {
        try { Promise.prototype.then.call(result, () => {}, () => {}); } catch { /* Not a Promise. */ }
      }
    } catch { /* Consumer teardown cannot prevent camera disposal. */ }
    localFeatures?.close();
    if (timer !== null) cancel(timer); timer = null;
    renderer?.dispose(); renderer = null; tracker.reset();
    if (texture !== null) releaseTexture(texture); texture = null;
  }
  function fail(reason) { dispose(reason); onFailure(reason); }
  function tick() {
    if (disposed || ticking) return;
    timer = null; ticking = true;
    try {
      const before = nowPerformance();
      if (disposed) return;
      if (!finite(before)) throw Error('invalid-receipt-clock');
      const pixels = renderer.read(); if (disposed) return;
      const after = nowPerformance(); if (disposed) return;
      const receivedSessionMs = nowSessionMs(); if (disposed) return;
      if (!finite(after) || after < before || !finite(receivedSessionMs) || receivedSessionMs < 0) throw Error('invalid-receipt-clock');
      const sequence = ordinal++;
      const receiptClock = { id: 'expo-js-performance', epoch, value: after, unit: 'ms', semantics: 'receipt-only',
        mappedSessionMs: null, mappingErrorMs: null, acquisitionQualified: false };
      const feature = tracker.accept({ width: WIDTH, height: HEIGHT, stride: WIDTH * 4, format: 'rgba8', data: pixels,
        frameId: `${epoch}:gl-output-pixel-frame`, epoch, imageTransformId: LOCAL_PIXEL_TRANSFORM,
        callbackFrameId: `${epoch}:read-attempt-${sequence}`, callbackSequence: sequence,
        nativeFrameId: null, receiptClock, captureClock: null, presentationClock: null, mediaClock: null });
      if (disposed) return;
      localFeatures?.deliver(feature, { readOrdinal: sequence, imageFrameId: `${epoch}:gl-output-pixel-frame`,
        pixelTransformId: LOCAL_PIXEL_TRANSFORM,
        width: WIDTH, height: HEIGHT, beforeMs: before, afterMs: after });
      if (disposed) return;
      if (Object.prototype.hasOwnProperty.call(statesSinceSummary, feature.state)) statesSinceSummary[feature.state]++;
      if (after - lastSummary >= SUMMARY_MS) {
        lastSummary = after;
        onSummary({ kind: 'camera-pixel-candidate', state: feature.state, reason: feature.reason,
          quality: { ...feature.quality }, statesSinceSummary: { ...statesSinceSummary }, readAttempts: ordinal, callbackSequence: sequence, receivedSessionMs, receiptClock: { ...receiptClock },
          readbackPerformance: { beforeMs: before, afterMs: after }, frameId: feature.provenance?.frameId ?? null,
          epoch, width: WIDTH, height: HEIGHT, coordinateUnit: 'pixels',
          pixelTransform: 'gl-bottom-up-rows-flipped-to-top-down;normalized-uv-resize;source-aspect-unknown',
          textureUvAtOutputPixelCenter: { u: `(x+0.5)/${WIDTH}`, v: `1-(y+0.5)/${HEIGHT}`, origin: 'output-top-left-pixel-indices' },
          previewCropUsedForCalibration: false,
          rawSourceWidth: null, rawSourceHeight: null, physicalSensorOrientation: 'unknown', physicalSensorRotation: null,
          mirroring: 'unknown', captureTimestamp: null, nativeFrameId: null,
          intrinsics: null, extrinsics: null, acquisitionQualification: 'unknown', metricPose: null, walkingHeadingRad: null });
        statesSinceSummary = { unknown: 0, seeded: 0, tracked: 0 };
      }
      if (!disposed) {
        const elapsed = nowPerformance() - before; if (disposed) return;
        const pending = schedule(tick, Math.max(0, INTERVAL_MS - elapsed));
        if (disposed) cancel(pending); else timer = pending;
      }
    } catch { if (!disposed) fail('camera-readback-or-frontend-failed'); }
    finally { ticking = false; }
  }
  const pipeline = { dispose, async start() {
    if (started || disposed) return false;
    started = true;
    try {
      const value = await createCameraTextureAsync();
      if (disposed) { releaseTexture(value); return false; }
      if (value == null) throw Error('missing-camera-texture');
      texture = value;
      renderer = createPixelRenderer(gl, texture, readbackProfile);
      if (disposed) { renderer.dispose(); renderer = null; return false; }
      const pending = schedule(tick, 0);
      if (disposed) { cancel(pending); return false; }
      timer = pending; return true;
    } catch { if (!disposed) fail('camera-texture-unavailable'); return false; }
  } };
  // Captured before any frame or async start; callers need not infer scope from a DTO.
  Object.defineProperty(pipeline, 'localFeatureSource', { value: localFeatureSource, enumerable: true });
  return pipeline;
}

class CameraModeGate {
  constructor({ requestPermission, onChange }) { this.requestPermission = requestPermission; this.onChange = onChange; this.active = false; this.disposed = false; this.token = 0; this.state = { enabled: false, pending: false, reason: 'off' }; }
  emit(next) { this.state = next; if (!this.disposed) this.onChange({ ...next }); }
  setActive(active, reason = 'test-inactive-or-background') { this.active = active; if (!active) this.disable(reason); }
  disable(reason = 'off') { this.token++; this.emit({ enabled: false, pending: false, reason }); }
  async enable() {
    if (this.disposed || !this.active || this.state.pending || this.state.enabled) return;
    const token = ++this.token; this.emit({ enabled: false, pending: true, reason: 'requesting-camera' });
    try {
      const permission = await this.requestPermission();
      if (token !== this.token || this.disposed || !this.active) return;
      this.emit({ enabled: permission?.granted === true, pending: false,
        reason: permission?.granted === true ? 'on' : permission?.granted === false ? 'camera-denied' : 'camera-unavailable' });
    } catch { if (token === this.token && !this.disposed) this.emit({ enabled: false, pending: false, reason: 'camera-unavailable' }); }
  }
  dispose() { this.token++; this.disposed = true; this.active = false; this.state = { enabled: false, pending: false, reason: 'disposed' }; }
}
module.exports = { createCameraObservationPipeline, createPixelRenderer, CameraModeGate,
  CAMERA_OBSERVATION_CONFIG: Object.freeze({ width: WIDTH, height: HEIGHT, maxReadAttemptsHz: 8, summaryIntervalMs: SUMMARY_MS }) };
