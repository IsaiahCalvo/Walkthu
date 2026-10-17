const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { createCameraObservationPipeline, createPixelRenderer, CameraModeGate, CAMERA_OBSERVATION_CONFIG } = require('./pipeline');
const { createCameraSessionCallbacks } = require('./session-callbacks');
const { buildCameraStatus, createCameraStatusDispatcher, cameraModeStatus } = require('./status');
let VisualFeatureTracker, FeatureObservationAdapter;
test.before(async () => {
  const base = process.env.WALKTHU_VISUAL_FEATURES_PATH || path.resolve(__dirname, '../../visual-features');
  ({ VisualFeatureTracker } = await import(pathToFileURL(path.join(base, 'tracker.js')).href));
  ({ FeatureObservationAdapter } = await import(pathToFileURL(path.join(base, 'feature-observations.js')).href));
});
function deferred() { let resolve; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; }
function fixture(options = {}) {
  let time = 100, frameIndex = 0, handle = 0;
  const calls = [], timers = new Map(), summaries = [], failures = [], released = [];
  const gl = {};
  for (const name of ['VERTEX_SHADER', 'FRAGMENT_SHADER', 'COMPILE_STATUS', 'LINK_STATUS', 'ARRAY_BUFFER', 'STATIC_DRAW', 'TEXTURE_2D',
    'TEXTURE_MIN_FILTER', 'TEXTURE_MAG_FILTER', 'LINEAR', 'TEXTURE_WRAP_S', 'TEXTURE_WRAP_T', 'CLAMP_TO_EDGE', 'RGBA', 'UNSIGNED_BYTE',
    'FRAMEBUFFER', 'COLOR_ATTACHMENT0', 'FRAMEBUFFER_COMPLETE', 'FLOAT', 'TEXTURE0', 'TRIANGLE_STRIP', 'NO_ERROR']) gl[name] = ++handle;
  for (const name of ['Shader', 'Program', 'Buffer', 'Texture', 'Framebuffer']) {
    gl[`create${name}`] = () => { const obj = { name, id: ++handle }; calls.push([`create${name}`, obj]); return obj; };
    gl[`delete${name}`] = obj => calls.push([`delete${name}`, obj]);
  }
  for (const name of ['shaderSource', 'compileShader', 'attachShader', 'linkProgram', 'bindBuffer', 'bufferData', 'bindTexture',
    'texParameteri', 'texImage2D', 'bindFramebuffer', 'framebufferTexture2D', 'viewport', 'useProgram', 'enableVertexAttribArray',
    'vertexAttribPointer', 'activeTexture', 'uniform1i', 'drawArrays', 'flush', 'endFrameEXP']) gl[name] = (...args) => calls.push([name, ...args]);
  gl.getShaderParameter = () => options.badShader !== true;
  gl.getProgramParameter = () => true;
  gl.checkFramebufferStatus = () => options.badFramebuffer ? -1 : gl.FRAMEBUFFER_COMPLETE;
  gl.getAttribLocation = () => 0; gl.getUniformLocation = () => ({ id: 900 }); gl.getError = () => gl.NO_ERROR;
  gl.readPixels = (x, y, width, height, format, type, pixels) => {
    calls.push(['readPixels', x, y, width, height, format, type, pixels.length]);
    if (options.readFailure) throw Error('authored-native-read-failure');
    const dx = options.repeated ? 0 : frameIndex % 3;
    for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) {
      const topY = height - 1 - row, sx = Math.max(0, column - dx);
      const value = ((Math.floor(sx / 5) * 73856093 ^ Math.floor(topY / 5) * 19349663) >>> 0) % 220 + 15;
      pixels.set([value, value, value, 255], 4 * (row * width + column));
    }
    frameIndex++; time += 2;
  };
  const make = overrides => createCameraObservationPipeline({ gl, Tracker: VisualFeatureTracker, ObservationAdapter: FeatureObservationAdapter, sessionKey: 'authored-session',
    createCameraTextureAsync: async () => ({ id: 'native-camera-texture' }), destroyCameraTextureAsync: async texture => released.push(texture),
    nowPerformance: () => time, nowSessionMs: () => time - 100, onSummary: summary => summaries.push(summary), onFailure: reason => failures.push(reason),
    schedule: (fn, delay) => { const id = ++handle; timers.set(id, { fn, delay }); return id; }, cancel: id => timers.delete(id), ...overrides });
  return { gl, calls, summaries, failures, released, timers, make,
    next() { const [id, timer] = timers.entries().next().value; timers.delete(id); time += timer.delay; timer.fn(); },
    readCount() { return calls.filter(call => call[0] === 'readPixels').length; } };
}

test('protocol budget is fixed before native-boundary tests', () => {
  assert.deepEqual(CAMERA_OBSERVATION_CONFIG, { width: 160, height: 120, maxReadAttemptsHz: 8, summaryIntervalMs: 1000 });
  assert.equal(createHash('sha256').update(readFileSync(path.join(__dirname, 'protocol.md'))).digest('hex'), 'c2e02595b8f82ce7e25dfa5f6015cab3372451f9e43289a7836b09febf7074f2');
});
test('native GL path compiles, links, draws to its bounded framebuffer and uses actual readPixels', () => {
  const f = fixture(); const renderer = createPixelRenderer(f.gl, { id: 'camera' });
  const pixels = renderer.read();
  assert.equal(pixels.length, 160 * 120 * 4); assert.equal(f.readCount(), 1);
  assert.ok(f.calls.some(call => call[0] === 'framebufferTexture2D'));
  assert.ok(f.calls.some(call => call[0] === 'drawArrays' && call[3] === 4));
  const topLeft = ((0 * 73856093 ^ 0 * 19349663) >>> 0) % 220 + 15;
  const bottomLeft = ((0 * 73856093 ^ Math.floor(119 / 5) * 19349663) >>> 0) % 220 + 15;
  assert.equal(pixels[0], topLeft); assert.equal(pixels[119 * 160 * 4], bottomLeft);
  renderer.dispose(); renderer.dispose();
  for (const name of ['Program', 'Buffer', 'Texture', 'Framebuffer']) assert.equal(f.calls.filter(call => call[0] === `delete${name}`).length, 1);
  assert.equal(f.calls.filter(call => call[0] === 'deleteShader').length, 2);
});
test('real frontend consumes native-boundary pixels; summaries are throttled and contain no image or feature arrays', async () => {
  const f = fixture(); const pipeline = f.make(); assert.equal(await pipeline.start(), true);
  for (let i = 0; i < 17; i++) { assert.equal(f.timers.size, 1); f.next(); }
  assert.equal(f.readCount(), 17); assert.equal(f.summaries.length, 3);
  assert.ok(f.summaries[0].quality.seeded >= 8);
  assert.ok(f.summaries.slice(1).some(summary => summary.statesSinceSummary.tracked > 0));
  for (const summary of f.summaries) {
    assert.equal(summary.nativeFrameId, null); assert.equal(summary.captureTimestamp, null);
    assert.equal(summary.intrinsics, null); assert.equal(summary.extrinsics, null);
    assert.equal(summary.rawSourceWidth, null); assert.equal(summary.rawSourceHeight, null); assert.equal(summary.physicalSensorRotation, null);
    assert.equal(summary.previewCropUsedForCalibration, false);
    assert.deepEqual(summary.textureUvAtOutputPixelCenter, { u: '(x+0.5)/160', v: '1-(y+0.5)/120', origin: 'output-top-left-pixel-indices' });
    assert.equal(summary.acquisitionQualification, 'unknown'); assert.equal(summary.metricPose, null);
    assert.match(summary.pixelTransform, /bottom-up-rows-flipped-to-top-down/);
    assert.equal(summary.receiptClock.semantics, 'receipt-only'); assert.equal(summary.receiptClock.mappedSessionMs, null);
    assert.ok(summary.readbackPerformance.afterMs >= summary.readbackPerformance.beforeMs);
    assert.ok(!('data' in summary) && !('tracks' in summary) && !('pixels' in summary));
    assert.doesNotThrow(() => JSON.stringify(summary));
  }
  assert.ok(f.summaries[1].receiptClock.value - f.summaries[0].receiptClock.value >= 1000);
  pipeline.dispose(); assert.equal(f.timers.size, 0); assert.equal(f.released.length, 1);
});
test('repeated pixels remain freshness unknown in real frontend and interval aggregates retain that loss', async () => {
  const f = fixture({ repeated: true }), pipeline = f.make(); await pipeline.start();
  for (let i = 0; i < 9; i++) f.next();
  assert.ok(f.summaries[1].statesSinceSummary.unknown > 0);
  assert.equal(f.summaries[1].nativeFrameId, null); assert.equal(f.summaries[1].acquisitionQualification, 'unknown');
  pipeline.dispose();
});
test('disposing before camera texture resolves releases it without drawing or scheduling', async () => {
  const pending = deferred(), f = fixture(), pipeline = f.make({ createCameraTextureAsync: () => pending.promise });
  const starting = pipeline.start(); pipeline.dispose(); pending.resolve({ id: 'late-camera' });
  assert.equal(await starting, false); assert.equal(f.released.length, 1); assert.equal(f.timers.size, 0); assert.equal(f.calls.length, 0);
});
test('stop/unmount cancels pending read and releases native texture once, with no late summaries', async () => {
  const f = fixture(), pipeline = f.make(); await pipeline.start(); pipeline.dispose(); pipeline.dispose();
  assert.equal(f.timers.size, 0); assert.equal(f.readCount(), 0); assert.equal(f.summaries.length, 0); assert.equal(f.released.length, 1);
  assert.equal(await pipeline.start(), false);
});
test('shader/framebuffer/native read failure releases GPU/camera resources and stays failed', async () => {
  for (const options of [{ badShader: true }, { badFramebuffer: true }, { readFailure: true }]) {
    const f = fixture(options), pipeline = f.make(); const started = await pipeline.start();
    if (started) f.next();
    assert.equal(f.failures.length, 1); assert.equal(f.released.length, 1); assert.equal(f.timers.size, 0);
    assert.equal(f.summaries.length, 0); assert.ok(f.calls.some(call => call[0] === 'deleteShader'));
  }
});
test('missing native camera integration fails explicitly rather than claiming a working capture', async () => {
  const f = fixture(), pipeline = f.make({ createCameraTextureAsync: async () => { throw Error('unavailable'); } });
  assert.equal(await pipeline.start(), false); assert.deepEqual(f.failures, ['camera-texture-unavailable']); assert.equal(f.readCount(), 0);
});
test('camera is default off and never requests permission merely because the normal test starts', () => {
  let requests = 0; const gate = new CameraModeGate({ requestPermission: async () => { requests++; return { granted: true }; }, onChange() {} });
  gate.setActive(true); assert.equal(requests, 0); assert.equal(gate.state.enabled, false); gate.dispose();
});
test('explicit enabling requests camera only, denial and permission failure never enable it', async () => {
  for (const requestPermission of [async () => ({ granted: false }), async () => { throw Error('permission-failure'); }]) {
    const states = [], gate = new CameraModeGate({ requestPermission, onChange: state => states.push(state) });
    gate.setActive(true); await gate.enable(); assert.equal(gate.state.enabled, false); assert.equal(gate.state.pending, false);
    assert.ok(['camera-denied', 'camera-unavailable'].includes(gate.state.reason)); gate.dispose();
  }
});
test('background/stop invalidates in-flight permission; foreground does not auto-enable', async () => {
  const pending = deferred(), states = [];
  const gate = new CameraModeGate({ requestPermission: () => pending.promise, onChange: state => states.push(state) });
  gate.setActive(true); const enabling = gate.enable(); gate.setActive(false); pending.resolve({ granted: true }); await enabling;
  assert.equal(gate.state.enabled, false); gate.setActive(true); assert.equal(gate.state.enabled, false);
  await gate.enable(); assert.equal(gate.state.enabled, true); gate.setActive(false); assert.equal(gate.state.enabled, false); gate.dispose();
});
test('unmount invalidates late permission callbacks and never invokes a recorder or audio pause API', async () => {
  const pending = deferred(), states = [], gate = new CameraModeGate({ requestPermission: () => pending.promise, onChange: state => states.push(state) });
  gate.setActive(true); const enabling = gate.enable(); gate.dispose(); const count = states.length;
  pending.resolve({ granted: true }); await enabling; assert.equal(states.length, count); assert.equal(gate.state.enabled, false);
  const entry = readFileSync(path.join(__dirname, 'CameraObservationPanel.js'), 'utf8');
  assert.ok(!entry.includes("from 'expo-camera'") && !entry.includes("from 'expo-gl'"));
  assert.match(entry, /require\('\.\/NativeCameraGaugePanel'\)/);
  const wrapper = readFileSync(path.join(__dirname, 'NativeCameraGaugePanel.js'), 'utf8');
  assert.match(wrapper, /import\s*\{\s*NativeCameraObservationPanel\s*\}\s*from '\.\/NativeCameraObservationPanel'/);
  assert.ok(!wrapper.includes("from 'expo-camera'") && !wrapper.includes("from 'expo-gl'"));
  const source = entry + wrapper + readFileSync(path.join(__dirname, 'NativeCameraObservationPanel.js'), 'utf8');
  assert.ok(!source.includes("control('pause')") && !source.includes('pauseAsync') && !source.includes('recordAsync') && !source.includes('takePictureAsync'));
});
test('retained native callbacks from a stopped old session cannot disable a newly enabled session', async () => {
  const deliveries = [];
  const gate = new CameraModeGate({ requestPermission: async () => ({ granted: true }), onChange() {} });
  gate.setActive(true); await gate.enable();
  const makeSession = name => createCameraSessionCallbacks({
    onReady: () => deliveries.push(`${name}:ready`),
    onContext: context => deliveries.push(`${name}:${context}`),
    onSummary: summary => deliveries.push(`${name}:${summary}`),
    onFailure: reason => { deliveries.push(`${name}:${reason}`); gate.disable(reason); },
  });
  const old = makeSession('old'); old.callbacks.onReady(); old.setActive(false);
  gate.setActive(false); gate.setActive(true); await gate.enable();
  const current = makeSession('new');
  old.callbacks.onFailure('late-preview-error'); old.callbacks.onReady();
  old.callbacks.onContext('late-context'); old.callbacks.onSummary('late-summary');
  assert.equal(gate.state.enabled, true); assert.deepEqual(deliveries, ['old:ready']);
  current.callbacks.onReady(); current.callbacks.onContext('current-context');
  current.callbacks.onFailure('current-preview-error');
  assert.equal(gate.state.enabled, false);
  assert.deepEqual(deliveries, ['old:ready', 'new:ready', 'new:current-context', 'new:current-preview-error']);
  current.setActive(false); gate.dispose();
});
test('same mounted session supports effect cleanup/replay but callbacks stay inert after final cleanup', () => {
  const deliveries = [], session = createCameraSessionCallbacks({ onReady: () => deliveries.push('ready') });
  const retainedNativeCallback = session.callbacks.onReady;
  session.setActive(false); retainedNativeCallback(); assert.deepEqual(deliveries, []);
  session.setActive(true); retainedNativeCallback(); assert.deepEqual(deliveries, ['ready']);
  session.setActive(false); retainedNativeCallback(); assert.deepEqual(deliveries, ['ready']);
});
test('camera status history preserves permission/failed/background/off without claiming readable camera or pose', async () => {
  let time = 10;
  const observations = [], dispatcher = createCameraStatusDispatcher({ sessionKey: 'status-session', nowPerformance: () => time++,
    nowSessionMs: () => time - 10, onStatus: observation => observations.push(observation) });
  const gate = new CameraModeGate({ requestPermission: async () => ({ granted: true }),
    onChange: mode => dispatcher.emit(...cameraModeStatus(mode)) });
  dispatcher.emit('off', 'default-off'); gate.setActive(true); await gate.enable();
  gate.disable('camera-preview-unavailable'); await gate.enable(); gate.setActive(false, 'app-background');
  dispatcher.emit('unsupported', 'native-module-unavailable'); dispatcher.emit('failed', 'native-view-render-failed');
  dispatcher.emit('off', 'test-stopped');
  assert.deepEqual(observations.map(({ status, reason }) => [status, reason]), [
    ['off', 'default-off'], ['requesting', 'requesting-camera'], ['warming', 'permission-granted'],
    ['failed', 'camera-preview-unavailable'], ['requesting', 'requesting-camera'], ['warming', 'permission-granted'],
    ['suspended', 'app-background'], ['unsupported', 'native-module-unavailable'], ['failed', 'native-view-render-failed'], ['off', 'test-stopped'],
  ]);
  for (const value of observations) {
    assert.equal(value.sessionKey, 'status-session'); assert.equal(value.nativeFrameId, null); assert.equal(value.captureTimestamp, null);
    assert.equal(value.acquisitionQualification, 'unknown'); assert.equal(value.metricPose, null); assert.equal(value.walkingHeadingRad, null);
    assert.equal(value.state, 'unknown'); assert.equal(value.receiptClock.mappedSessionMs, null);
    assert.equal(value.receiptClock.semantics, 'receipt-only'); assert.ok(Number.isFinite(value.receiptClock.value));
    assert.ok(!('data' in value) && !('tracks' in value)); assert.doesNotThrow(() => JSON.stringify(value));
  }
  gate.dispose();
});
test('denial and request failure remain explicit; duplicate transitions and hostile toggling are bounded', async () => {
  for (const permission of [async () => ({ granted: false }), async () => { throw Error('private detail not logged'); }]) {
    const values = [], dispatcher = createCameraStatusDispatcher({ sessionKey: 'session', nowPerformance: () => 100,
      nowSessionMs: () => 0, onStatus: value => values.push(value) });
    const gate = new CameraModeGate({ requestPermission: permission, onChange: mode => dispatcher.emit(...cameraModeStatus(mode)) });
    gate.setActive(true); await gate.enable(); assert.ok(['denied', 'failed'].includes(values.at(-1).status));
    const count = values.length; assert.equal(dispatcher.emit(...cameraModeStatus(gate.state)), false); assert.equal(values.length, count);
    for (let i = 0; i < 100; i++) dispatcher.emit(i % 2 ? 'off' : 'warming', i % 2 ? 'explicit-off' : 'permission-granted');
    assert.equal(values.length, 64); assert.equal(values.at(-1).reason, 'status-limit'); gate.dispose();
  }
});
test('invalid status clocks remain unknown and status accepts no arbitrary raw failure payload', () => {
  const values = [], dispatcher = createCameraStatusDispatcher({ sessionKey: 'session', nowPerformance: () => NaN,
    nowSessionMs: () => { throw Error('unavailable'); }, onStatus: value => values.push(value) });
  dispatcher.emit('failed', 'camera-unavailable'); assert.equal(values[0].receiptClock.value, null); assert.equal(values[0].receivedSessionMs, null);
  assert.throws(() => buildCameraStatus({ sessionKey: '', status: 'off', reason: 'explicit-off' }), TypeError);
  assert.throws(() => dispatcher.emit('failed', 'arbitrary-error-with-private-data'), TypeError);
  assert.equal(values.length, 1);
});
test('missing/malformed permission result is unavailable rather than invented permission denial', async () => {
  for (const response of [null, undefined, {}, { status: 'granted' }, { granted: 'true' }]) {
    const gate = new CameraModeGate({ requestPermission: async () => response, onChange() {} });
    gate.setActive(true); await gate.enable(); assert.equal(gate.state.enabled, false);
    assert.equal(gate.state.reason, 'camera-unavailable'); gate.dispose();
  }
});


test('optional real-adapter DTOs arrive for every read before unchanged summaries', async () => {
  const f = fixture(), values = [], order = [], pipeline = f.make({ onLocalFeatures(value) { values.push(value); order.push(`local:${value.readOrdinal}`); }, onSummary(value) { order.push(`summary:${value.callbackSequence}`); f.summaries.push(value); } });
  await pipeline.start(); for (let i = 0; i < 12; i++) f.next();
  assert.equal(values.length, 12); assert.deepEqual(values.map(v => v.readOrdinal), Array.from({ length: 12 }, (_, i) => i)); assert.deepEqual(order.slice(0, 2), ['local:0', 'summary:0']);
  assert.equal(values[0].state, 'seeded'); assert.deepEqual(values[0].features, []);
  const observed = values.filter(v => v.state === 'observed'); assert.ok(observed.length > 1);
  assert.ok(observed.every(v => v.features.length <= 80 && v.features.every(p => Number.isSafeInteger(p.id) && p.id >= 1)));
  assert.ok(observed[1].features.some(p => observed[0].features.some(previous => previous.id === p.id)));
  for (const value of values) { assert.ok(Object.isFrozen(value) && Object.isFrozen(value.features)); assert.equal(value.captureTimestamp, null); assert.equal(value.nativeFrameId, null); assert.equal(value.receiptClock.id, 'expo-js-performance'); assert.equal(value.receiptClock.semantics, 'receipt-only'); assert.ok(value.receiptClock.afterMs >= value.receiptClock.beforeMs); assert.ok(!('data' in value) && !('pixels' in value)); }
  for (const summary of f.summaries) assert.ok(!('features' in summary) && !('tracks' in summary) && !('data' in summary));
  pipeline.dispose();
});
test('default observation recording does not construct or expose a local feature consumer', async () => {
  let constructions = 0; class ForbiddenAdapter { constructor() { constructions++; throw Error('must-not-construct'); } }
  const f = fixture(), pipeline = f.make({ ObservationAdapter: ForbiddenAdapter }); await pipeline.start(); for (let i = 0; i < 9; i++) f.next();
  assert.equal(constructions, 0); assert.equal(f.summaries.length, 2); assert.equal(f.failures.length, 0);
  assert.ok(f.summaries.every(value => !('features' in value) && !('observations' in value) && !('tracks' in value))); pipeline.dispose();
});
test('throwing local sink retires itself while ordinary observations continue', async () => {
  const f = fixture(); let calls = 0; const pipeline = f.make({ onLocalFeatures() { calls++; throw Error('authored-local-consumer'); } }); await pipeline.start(); for (let i = 0; i < 9; i++) f.next();
  assert.equal(calls, 1); assert.equal(f.readCount(), 9); assert.equal(f.summaries.length, 2); assert.deepEqual(f.failures, []); pipeline.dispose();
});
test('local callback disposal suppresses same-read summary scheduling and retained reads', async () => {
  const f = fixture(); let calls = 0, pipeline; pipeline = f.make({ onLocalFeatures() { calls++; pipeline.dispose(); } }); await pipeline.start(); const retained = f.timers.values().next().value.fn; f.next(); retained();
  assert.equal(calls, 1); assert.equal(f.readCount(), 1); assert.equal(f.summaries.length, 0); assert.equal(f.timers.size, 0); assert.equal(f.released.length, 1); assert.deepEqual(f.failures, []);
});
test('reentrant read from local callback has no second read or queued delivery', async () => {
  const f = fixture(); let retained, calls = 0; const pipeline = f.make({ onLocalFeatures() { calls++; retained(); } }); await pipeline.start(); retained = f.timers.values().next().value.fn; f.next();
  assert.equal(calls, 1); assert.equal(f.readCount(), 1); assert.equal(f.summaries.length, 1); assert.equal(f.timers.size, 1); pipeline.dispose();
});
test('retired pipeline cannot deliver into a new owner epoch', async () => {
  const old = fixture(), current = fixture(), before = [], after = [], first = old.make({ onLocalFeatures(value) { before.push(value); } }), second = current.make({ onLocalFeatures(value) { after.push(value); } });
  await first.start(); const retained = old.timers.values().next().value.fn; old.next(); first.dispose(); await second.start(); retained(); current.next();
  assert.equal(before.length, 1); assert.equal(after.length, 1); assert.notEqual(before[0].epoch, after[0].epoch); assert.equal(after[0].readOrdinal, 0); second.dispose();
});
test('disposal inside tracker acceptance or post-summary clock stops later delivery', async () => {
  { const f = fixture(); let pipeline, delivered = 0; class Tracker { reset() {} accept() { pipeline.dispose(); return {}; } } pipeline = f.make({ Tracker, onLocalFeatures() { delivered++; } }); await pipeline.start(); f.next(); assert.equal(delivered, 0); assert.equal(f.summaries.length, 0); assert.equal(f.timers.size, 0); }
  { const f = fixture(); let pipeline, clock = 0; pipeline = f.make({ nowPerformance() { clock++; if (clock === 3) pipeline.dispose(); return 100 + clock; } }); await pipeline.start(); f.next(); assert.equal(f.summaries.length, 1); assert.equal(f.timers.size, 0); }
});

test('producer construction exposes immutable actual local scope before any image read', async () => {
  const f = fixture(), values = [], pipeline = f.make({ onLocalFeatures(value) { values.push(value); } });
  const scope = pipeline.localFeatureSource;
  assert.equal(f.readCount(), 0); assert.equal(values.length, 0);
  assert.equal(scope.protocol, 'walkthu-go-local-feature-source/v1');
  assert.match(scope.epoch, /^authored-session:camera-observation-\d+$/);
  assert.equal(scope.imageFrameId, `${scope.epoch}:gl-output-pixel-frame`);
  assert.equal(scope.width, 160); assert.equal(scope.height, 120);
  assert.equal(scope.sourceQualified, false); assert.equal(scope.processingDeclaration, null);
  assert.equal(scope.availability, 'construction-scope-not-camera-readiness');
  assert.equal(scope.captureClock, null); assert.equal(scope.nativeFrameId, null);
  assert.ok(Object.isFrozen(scope)); assert.equal(Reflect.set(pipeline, 'localFeatureSource', {}), false);
  await pipeline.start(); f.next();
  assert.equal(values[0].epoch, scope.epoch); assert.equal(values[0].imageFrameId, scope.imageFrameId);
  assert.equal(values[0].pixelTransformId, scope.pixelTransformId);
  assert.equal(values[0].width, scope.width); assert.equal(values[0].height, scope.height);
  pipeline.dispose(); assert.equal(pipeline.localFeatureSource, scope);
});
test('processing identity is an owned explicit declaration separate from producer facts', async () => {
  const declaration = { protocol: 'walkthu-go-declared-processing-source/v1', processingImplementationSha256: 'a'.repeat(64) };
  const f = fixture(), pipeline = f.make({ localProcessingDeclaration: declaration });
  const scope = pipeline.localFeatureSource;
  declaration.processingImplementationSha256 = 'b'.repeat(64);
  assert.equal(scope.processingDeclaration.processingImplementationSha256, 'a'.repeat(64));
  assert.equal(scope.processingDeclaration.authority, 'caller-declared-source-not-runtime-attestation');
  assert.equal(scope.sourceQualified, false); assert.ok(Object.isFrozen(scope.processingDeclaration));
  assert.equal(Object.isFrozen(declaration), false); assert.equal('processingImplementationSha256' in scope, false);
  await pipeline.start(); f.next(); assert.equal(f.summaries.length, 1); pipeline.dispose();
});
test('malformed or hostile optional processing declarations stay unknown without stopping recording', async () => {
  let getterReads = 0;
  const getter = Object.defineProperty({ protocol: 'walkthu-go-declared-processing-source/v1' }, 'processingImplementationSha256',
    { enumerable: true, get() { getterReads++; throw Error('hostile-declaration'); } });
  const hostile = new Proxy({}, { ownKeys() { throw Error('hostile-declaration-proxy'); } });
  for (const declaration of [null, {}, { protocol: 'wrong', processingImplementationSha256: 'a'.repeat(64) },
    { protocol: 'walkthu-go-declared-processing-source/v1', processingImplementationSha256: true },
    { protocol: 'walkthu-go-declared-processing-source/v1', processingImplementationSha256: 'a'.repeat(64), qualified: true }, getter, hostile]) {
    const f = fixture(), pipeline = f.make({ localProcessingDeclaration: declaration });
    assert.equal(pipeline.localFeatureSource.processingDeclaration, null);
    await pipeline.start(); f.next(); assert.equal(f.summaries.length, 1); assert.deepEqual(f.failures, []); pipeline.dispose();
  }
  assert.equal(getterReads, 0);
});
test('separate pipeline instances retain distinct captured scopes and stale reads cannot rebind them', async () => {
  const old = fixture(), fresh = fixture(), before = [], after = [];
  const first = old.make({ onLocalFeatures(value) { before.push(value); } });
  const second = fresh.make({ onLocalFeatures(value) { after.push(value); } });
  assert.notEqual(first.localFeatureSource.epoch, second.localFeatureSource.epoch);
  await first.start(); const retained = old.timers.values().next().value.fn;
  old.next(); first.dispose(); await second.start(); retained(); fresh.next();
  assert.equal(before.length, 1); assert.equal(after.length, 1);
  assert.equal(before[0].epoch, first.localFeatureSource.epoch);
  assert.equal(after[0].epoch, second.localFeatureSource.epoch);
  assert.equal(after[0].readOrdinal, 0); second.dispose();
});
test('internal camera failure withdraws local authority before tracker and GL teardown', async () => {
  const f = fixture({ readFailure: true });
  class Tracker { reset() { f.calls.push(['tracker-reset']); } }
  const pipeline = f.make({ Tracker, onLocalSourceRetired(reason) { f.calls.push(['local-withdraw', reason]); } });
  await pipeline.start(); f.next(); pipeline.dispose();
  const withdraw = f.calls.findIndex(call => call[0] === 'local-withdraw');
  const reset = f.calls.findIndex(call => call[0] === 'tracker-reset');
  const gl = f.calls.findIndex(call => call[0] === 'deleteProgram');
  assert.ok(withdraw >= 0 && reset > withdraw && gl > withdraw);
  assert.equal(f.calls.filter(call => call[0] === 'local-withdraw').length, 1);
  assert.equal(f.calls[withdraw][1], 'camera-readback-or-frontend-failed');
  assert.deepEqual(f.failures, ['camera-readback-or-frontend-failed']); assert.equal(f.timers.size, 0);
});
test('failed or asynchronous consumer withdrawal never prevents pipeline disposal', async () => {
  for (const asyncFailure of [false, true]) {
    const f = fixture(); let withdrawals = 0;
    const pipeline = f.make({ onLocalSourceRetired() {
      withdrawals++;
      if (asyncFailure) return Promise.reject(Error('authored-consumer-close'));
      throw Error('authored-consumer-close');
    } });
    await pipeline.start(); pipeline.dispose(); pipeline.dispose();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(withdrawals, 1); assert.equal(f.timers.size, 0); assert.equal(f.released.length, 1);
    assert.equal(f.calls.filter(call => call[0] === 'deleteProgram').length, 1);
  }
});
