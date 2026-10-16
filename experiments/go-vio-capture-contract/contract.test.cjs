'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeBrowserFrame, summarizeNativeCamera, summarizeIOSImu, binary64SecondsToNanoseconds, createCaptureEpochGuard, createReceiptRoundTrip } = require('./contract.cjs');
function c(id, value, semantics, unit = 'ms', domain = 'dom-performance') {
  return { id, epoch: 'camera-epoch', value, unit, domain, semantics, acquisitionQualified: false, mappingErrorMs: null };
}
function browser(sequence = 0) {
  return { frameId: 'browser-presented-pixel-frame', epoch: 'camera-epoch', callbackSequence: sequence,
    width: 160, height: 120, sourceWidth: 640, sourceHeight: 480, imageTransformId: '640x480-letterbox160x120',
    orientation: { basis: 'browser-presented-video-pixels', rotationAppliedDegrees: 0, mirrorApplied: false, screenAngleDegrees: 0 },
    timingMode: 'video-frame-callback', pixelTransform: { scale: .25, translateX: 0, translateY: 0,
      convention: 'source-video-pixels-to-output-pixels', padding: 'transparent-letterbox' },
    receiptClock: c('dom-receipt', 110 + sequence, 'receipt-only'), callbackClock: c('dom-callback', 109 + sequence, 'callback-execution'),
    captureClock: null, presentationClock: c('dom-presentation', 108 + sequence, 'presentation-submission'),
    mediaClock: c('video-media', sequence / 15, 'presentation-media-time', 's', 'video-media-timeline'),
    expectedDisplayClock: c('dom-prediction', 125 + sequence, 'expected-display-prediction'), receiveClock: null,
    raw: { presentedFrames: sequence + 1 }, data: new Uint8Array(160 * 120 * 4), settings: { deviceId: 'not-exported' } };
}
function native(sequence = 0) {
  return { kind: 'camera-pixel-candidate', frameId: 'native-output-pixels', epoch: 'camera-epoch', callbackSequence: sequence,
    width: 160, height: 120, pixelTransform: 'normalized-uv-bottom-up-rows-flipped-to-top-down', previewCropUsedForCalibration: false,
    receiptClock: c('expo-js-performance', 102 + sequence, 'receipt-only', 'ms', null),
    readbackPerformance: { beforeMs: 100 + sequence, afterMs: 102 + sequence }, nativeFrameId: null, captureTimestamp: null };
}
function bridge() { return createReceiptRoundTrip({ nativeClockId: 'rn-performance', nativeEpoch: 'rn-runtime', domClockId: 'dom-performance', domEpoch: 'dom-navigation' }); }
function reply(p, before = 1005, after = 1007) { return { ...p, domReceiveMs: before, domSendMs: after }; }
test('browser metadata is copied with raw clocks, exact transform and all physical qualification unknown', () => {
  const f = browser(), r = summarizeBrowserFrame(f); f.receiptClock.value = 999; f.pixelTransform.scale = 99;
  assert.equal(r.receiptClock.value, 110); assert.equal(r.pixelTransform.scale, .25);
  for (const key of ['nativeCaptureId', 'intrinsics', 'cameraModel', 'cameraToImuExtrinsics', 'cameraToImuClockMapping', 'metricPose', 'walkingHeadingRad']) assert.equal(r[key], null);
  assert.equal(r.metricProviderEligible, false); assert.equal(r.presentedFramesSemantics, 'composition-counter-not-native-capture-id');
  assert.ok(!JSON.stringify(r).includes('not-exported')); assert.ok(!('data' in r)); assert.ok(Object.isFrozen(r));
  assert.equal(Object.isFrozen(f), false); assert.equal(Object.isFrozen(f.receiptClock), false);
});
test('optional browser captureTime is retained as source reported, not precise acquisition or IMU clock mapping', () => {
  const f = browser(); f.captureClock = c('dom-capture', 90, 'source-reported-acquisition');
  f.captureClock.acquisitionQualified = true; f.captureClock.mappingErrorMs = 0;
  const r = summarizeBrowserFrame(f); assert.equal(r.captureClock.value, 90); assert.equal(r.captureClock.acquisitionQualified, false);
  assert.equal(r.captureClock.mappingErrorMs, null); assert.equal(r.sourceReportedCaptureTime, true); assert.equal(r.cameraToImuClockMapping, null);
});
test('fallback mediaTime and composition ordinal never become native frame identity', () => {
  const f = browser(); f.timingMode = 'animation-frame-fallback'; f.raw.presentedFrames = null;
  const r = summarizeBrowserFrame(f); assert.equal(r.nativeCaptureId, null); assert.equal(r.raw, undefined); assert.equal(r.presentedFrames, null);
});
test('native GL readback summary cannot become per-frame observations or source acquisition', () => {
  const r = summarizeNativeCamera(native()); assert.equal(r.captureClock, null); assert.equal(r.sourceDimensions, null);
  assert.match(r.pixelAvailability, /has-no-pixels/); assert.match(r.readbackPerformance.semantics, /not-camera-acquisition/);
  assert.ok(r.blockers.includes('per-frame-observations-not-in-summary')); assert.equal(r.metricProviderEligible, false);
});
test('malformed values, arrays/coercion, counters and wrong clock semantics fail closed', () => {
  for (const mutate of [f => f.callbackSequence = Number.MAX_SAFE_INTEGER + 1, f => f.width = '160', f => f.width = -1,
    f => f.raw.presentedFrames = ['1'], f => f.receiptClock.value = NaN, f => f.receiptClock.semantics = 'source-reported-acquisition',
    f => f.captureClock = c('fake', 0, 'receipt-only'), f => f.pixelTransform.scale = Infinity]) {
    const f = browser(); mutate(f); assert.throws(() => summarizeBrowserFrame(f), TypeError);
  }
  const n = native(); n.readbackPerformance.beforeMs = 500; assert.throws(() => summarizeNativeCamera(n), TypeError);
});
test('capture guard retains fixed-size clock watermarks across absent optional clocks', () => {
  const guard = createCaptureEpochGuard({ route: 'expo-dom-browser-camera', epoch: 'camera-epoch' });
  const first = browser(); first.captureClock = c('dom-capture', 100, 'source-reported-acquisition'); assert.equal(guard.accept(first).accepted, true);
  assert.equal(guard.accept(browser(1)).accepted, true);
  const old = browser(2); old.captureClock = c('dom-capture', 99, 'source-reported-acquisition'); assert.equal(guard.accept(old).accepted, false);
  assert.equal(guard.accept(browser(3)).accepted, false);
});
test('geometry/camera/frame changes and callback duplicates require fresh epoch/backend reset', () => {
  for (const mutate of [f => f.sourceWidth = 320, f => f.frameId = 'new-lens', f => f.imageTransformId = 'rotated',
    f => f.epoch = 'other', f => f.receiptClock.epoch = 'other', f => f.callbackSequence = 0]) {
    const guard = createCaptureEpochGuard({ route: 'expo-dom-browser-camera', epoch: 'camera-epoch' });
    assert.equal(guard.accept(browser()).accepted, true); const second = browser(1); mutate(second); assert.equal(guard.accept(second).accepted, false);
    assert.throws(() => guard.reset('camera-epoch')); guard.reset('resume-1');
    const resumed = browser(); resumed.epoch = 'resume-1'; for (const [key, value] of Object.entries(resumed)) if (key.endsWith('Clock') && value) value.epoch = 'resume-1'; assert.equal(guard.accept(resumed).accepted, true);
  }
});
test('live mediaTime may stay zero: equality is not freshness or stationary proof', () => {
  const g = createCaptureEpochGuard({ route: 'expo-dom-browser-camera', epoch: 'camera-epoch' });
  assert.equal(g.accept(browser()).accepted, true); const f = browser(1); f.mediaClock.value = 0;
  const r = g.accept(f); assert.equal(r.accepted, true); assert.equal(r.metadata.metricProviderEligible, false);
});
test('four-clock receipt bounds use correct offset signs without choosing symmetric delay', () => {
  const b = bridge(), p = b.begin(10), r = b.finish(reply(p), 20, { equalRateClocksAttested: true });
  assert.equal(r.accepted, true); assert.ok(r.mapping.lowerOffsetMs <= 987); assert.ok(r.mapping.upperOffsetMs >= 995);
  const mapped = b.mapReceipt({ id: 'rn-performance', epoch: 'rn-runtime', value: 15, unit: 'ms', semantics: 'receipt-only' });
  assert.ok(mapped.lowerDomMs <= 1002); assert.ok(mapped.upperDomMs >= 1010); assert.equal(mapped.mappingErrorMs, null);
  assert.equal(r.mapping.sourceAcquisitionMapping, null); assert.equal(r.mapping.timestampPrecisionErrorMs, null);
});
test('receipt mapping cannot extrapolate, map CoreMotion, or pretend unknown drift/precision are zero', () => {
  const b = bridge(), p = b.begin(10); b.finish(reply(p), 20, { equalRateClocksAttested: true });
  const c = { id: 'rn-performance', epoch: 'rn-runtime', value: 15, unit: 'ms', semantics: 'receipt-only' };
  for (const patch of [{ id: 'coremotion-boot' }, { semantics: 'source-reported-acquisition' }, { unit: 's' }, { value: 21 }, { value: 9 }]) assert.equal(b.mapReceipt({ ...c, ...patch }), null);
});
test('equal-rate assumption, nonnegative network delay and bounded turnaround are explicit gates', () => {
  for (const [before, after, end, attested] of [[1005, 1007, 20, false], [1005, 1020, 20, true], [1005, 1004, 20, true], [1005, 1007, 261, true]]) {
    const b = bridge(), p = b.begin(10); assert.equal(b.finish(reply(p, before, after), end, { equalRateClocksAttested: attested }).accepted, false);
  }
});
test('stale/replayed/suspend replies and rollback cannot establish new offset bounds', () => {
  const b = bridge(), p = b.begin(10); assert.equal(b.begin(11), null); b.invalidate();
  assert.equal(b.finish(reply(p), 20, { equalRateClocksAttested: true }).accepted, false);
  const q = b.begin(30); assert.equal(b.finish(reply(q), 40, { equalRateClocksAttested: true }).accepted, true);
  assert.equal(b.begin(39), null);
  const next = b.begin(50); assert.equal(b.finish({ ...reply(next), domEpoch: 'other' }, 60, { equalRateClocksAttested: true }).accepted, false);
});

test('native iOS IMU preserves binary64 source seconds and asynchronous stream identity', () => {
  for (const kind of ['accelerometer', 'gyroscope']) {
    const sample = { x: .1, y: -.2, z: 1, timestamp: 123456.123456789 };
    const result = summarizeIOSImu(kind, sample, c('expo-js-performance', 123456130, 'receipt-only', 'ms', null), 'imu-session');
    assert.equal(result.sourceClock.value, sample.timestamp); assert.equal(result.sourceClock.unit, 's');
    assert.match(result.sourceClock.numericRepresentation, /not-exact-integer/);
    assert.equal(result.unit, kind === 'accelerometer' ? 'g' : 'rad/s');
    assert.equal(result.cameraClockMapping, null); assert.equal(result.backendInput, null); assert.equal(result.pairedAccelerometerGyroscopeSample, null);
    sample.x = 500; assert.equal(result.values[0], .1);
  }
  assert.throws(() => summarizeIOSImu('accelerometer', { x: 0, y: 0, z: 0, timestamp: '1' }, c('expo-js-performance', 1, 'receipt-only', 'ms', null), 'imu'), TypeError);
});

test('actual existing browser capture controller feeds this metadata boundary under authored hardware', async () => {
  const { pathToFileURL } = require('node:url'); const path = require('node:path');
  const { createBrowserCameraFrames } = await import(pathToFileURL(path.resolve(__dirname, '../../apps/web/src/components/viewer/indoor-tracking/browser-camera-frames.ts')).href);
  const eventTarget = () => ({ addEventListener() {}, removeEventListener() {} });
  let callback, stopped = 0, requested; const frames = [];
  const track = { ...eventTarget(), getSettings: () => ({ facingMode: 'environment', width: 640, height: 480, deviceId: 'synthetic-do-not-export' }), stop: () => stopped++ };
  const video = { ...eventTarget(), videoWidth: 640, videoHeight: 480, currentTime: 1, readyState: 2, play: async () => {}, pause() {},
    requestVideoFrameCallback: fn => { callback = fn; return 1; }, cancelVideoFrameCallback() {} };
  const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
  const canvas = { width: 0, height: 0, getContext: () => ({ clearRect() {}, drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(canvas.width * canvas.height * 4) }) }) };
  const capture = createBrowserCameraFrames({ onFrame: f => frames.push(f), onStatus() {}, nowSessionMs: () => 10,
    timeOriginPerformanceMs: 100, environment: { secureContext: true, getUserMedia: async constraints => { requested = constraints; return stream; },
      createVideo: () => video, createCanvas: () => canvas, performanceNow: () => 110,
      requestAnimationFrame() { throw Error('unexpected-fallback'); }, cancelAnimationFrame() {}, screenAngle: () => 0 } });
  assert.equal(await capture.start(), true); callback(109, { mediaTime: 1, presentedFrames: 1, captureTime: 100, width: 640, height: 480 });
  assert.equal(frames.length, 1); const result = summarizeBrowserFrame(frames[0]);
  assert.equal(result.width, 640); assert.equal(result.height, 480); assert.equal(result.captureClock.value, 100);
  assert.equal(result.receiptClock.reportedMappedSessionMs, 10); assert.equal(result.receiptClock.mappedSessionMs, null);
  assert.equal(result.metricProviderEligible, false); assert.equal(requested.audio, false);
  assert.ok(!JSON.stringify(result).includes('synthetic-do-not-export')); await capture.stop(); assert.equal(stopped, 1);
});
test('actual existing native GL controller summary feeds boundary without inventing frame metadata', async () => {
  const { createCameraObservationPipeline } = require('../iphone-motion-check/camera-observations/pipeline');
  let timer, nextConstant = 1, time = 100; const summaries = [], constants = new Map();
  const gl = new Proxy({ NO_ERROR: 0, getError: () => 0,
    getShaderParameter: () => true, getProgramParameter: () => true, checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    getAttribLocation: () => 0, getUniformLocation: () => ({}), readPixels: (_x, _y, _w, _h, _f, _t, pixels) => { pixels.fill(100); time += 2; } }, {
    get(target, key) { if (key in target) return target[key]; if (/^[A-Z_]+$/.test(key)) { if (!constants.has(key)) constants.set(key, nextConstant++); return constants.get(key); }
      return key.startsWith('create') ? () => ({}) : () => {}; }
  });
  class AuthoredTracker { accept(frame) { return { state: 'seeded', reason: 'authored-shape-only', quality: {}, provenance: { frameId: frame.frameId } }; } reset() {} }
  const pipeline = createCameraObservationPipeline({ gl, Tracker: AuthoredTracker, sessionKey: 'synthetic-native-session',
    createCameraTextureAsync: async () => ({}), destroyCameraTextureAsync: async () => {}, nowPerformance: () => time,
    nowSessionMs: () => time - 100, onSummary: s => summaries.push(s), schedule: fn => { timer = fn; return 1; }, cancel() {} });
  assert.equal(await pipeline.start(), true); timer(); assert.equal(summaries.length, 1);
  const result = summarizeNativeCamera(summaries[0]); assert.equal(result.width, 160); assert.equal(result.captureClock, null);
  assert.equal(result.cameraModel, null); assert.equal(result.nativeCaptureId, null); assert.equal(result.readbackPerformance.afterMs, 102); pipeline.dispose();
});

test('optional Image Capture track settings retain source units without fabricating per-frame exposure/K', () => {
  const f = browser(); Object.assign(f.settings, { exposureTime: 100, exposureMode: 'manual', focusDistance: .5, zoom: 2 });
  const r = summarizeBrowserFrame(f); assert.equal(r.reportedTrackSettings.exposureTime.unit, '100-microseconds');
  assert.equal(r.reportedTrackSettings.exposureTime.value, 100); assert.equal(r.exposureDurationSeconds, null);
  assert.equal(r.cameraModel, null); assert.equal(r.reportedTrackSettings.focusDistanceSetting, .5);
  const guard = createCaptureEpochGuard({ route: 'expo-dom-browser-camera', epoch: 'camera-epoch' });
  assert.equal(guard.accept(f).accepted, true); const changed = browser(1); Object.assign(changed.settings, f.settings, { zoom: 3 });
  assert.equal(guard.accept(changed).accepted, false);
});

test('source seconds convert exactly through binary64 rational arithmetic without JS ns precision loss', () => {
  const result = binary64SecondsToNanoseconds(12345678.125);
  assert.equal(result.integerNanoseconds, '12345678125000000'); assert.equal(result.rawSeconds, 12345678.125);
  assert.equal(result.nativeAcquisitionUncertaintyNs, null); assert.equal(result.sourceClockMapping, null);
  assert.equal(result.conversionRoundingBoundNs, .5); assert.match(result.rawBinary64Hex, /^[0-9a-f]{16}$/);
});
test('mechanical ns conversion tie-to-even, subnormal, exact int64 overflow and invalid guards', () => {
  assert.equal(binary64SecondsToNanoseconds(2 ** -10).integerNanoseconds, '976562');
  assert.equal(binary64SecondsToNanoseconds(3 * 2 ** -10).integerNanoseconds, '2929688');
  assert.equal(binary64SecondsToNanoseconds(Number.MIN_VALUE).integerNanoseconds, '0');
  assert.equal(binary64SecondsToNanoseconds(0).integerNanoseconds, '0');
  assert.equal(binary64SecondsToNanoseconds(9223372036).integerNanoseconds, '9223372036000000000');
  for (const value of [-0, -1, NaN, Infinity, '1', 9223372037]) assert.throws(() => binary64SecondsToNanoseconds(value), TypeError);
});

// Independent exact oracle: scale every binary64 rational to a shared 2^-1074 lattice.
function oracleUnits(value) {
  const buf = Buffer.alloc(8); buf.writeDoubleBE(value); const bits = buf.readBigUInt64BE();
  const negative = (bits >> 63n) !== 0n; const exponent = (bits >> 52n) & 2047n;
  const fraction = bits & 0xfffffffffffffn;
  const units = exponent === 0n ? fraction : (fraction + 0x10000000000000n) << (exponent - 1n);
  return negative ? -units : units;
}
test('adversarial large/cancelled receipt coordinates enclose exact rational offset and mapped bounds', () => {
  let initialInwardExamples = 0;
  for (const base of [2 ** 40, 2 ** 50, 2 ** 52]) {
    const a = .1, d = .6, b = base + .125, c = b + .25, v = .3;
    const exactLower = oracleUnits(c) - oracleUnits(d), exactUpper = oracleUnits(b) - oracleUnits(a);
    if (oracleUnits(c - d) > exactLower || oracleUnits(b - a) < exactUpper) initialInwardExamples++;
    const mapper = bridge(), p = mapper.begin(a), result = mapper.finish(reply(p, b, c), d, { equalRateClocksAttested: true });
    assert.equal(result.accepted, true); assert.ok(oracleUnits(result.mapping.lowerOffsetMs) <= exactLower);
    assert.ok(oracleUnits(result.mapping.upperOffsetMs) >= exactUpper);
    const mapped = mapper.mapReceipt({ id: 'rn-performance', epoch: 'rn-runtime', value: v, unit: 'ms', semantics: 'receipt-only' });
    assert.ok(oracleUnits(mapped.lowerDomMs) <= oracleUnits(v) + exactLower);
    assert.ok(oracleUnits(mapped.upperDomMs) >= oracleUnits(v) + exactUpper);
    assert.equal(result.mapping.timestampPrecisionErrorMs, null); assert.equal(result.mapping.driftBoundPpm, null);
  }
  assert.ok(initialInwardExamples >= 2);
});
test('native processing provenance rejects impossible completion/receipt ordering and mismatched epochs', () => {
  const early = native(); early.receiptClock.value = 101; assert.throws(() => summarizeNativeCamera(early), /receipt-precedes-readback/);
  const wrongEpoch = native(); wrongEpoch.receiptClock.epoch = 'other'; assert.throws(() => summarizeNativeCamera(wrongEpoch), /invalid-native-receipt/);
  const g = createCaptureEpochGuard({ route: 'expo-camera-gl-summary', epoch: 'camera-epoch' });
  assert.equal(g.accept(early).accepted, false); assert.equal(g.accept(native(1)).accepted, false);
});

test('native receipt provenance cannot claim the browser performance domain by relabelling', () => {
  const n = native(); n.receiptClock.domain = 'dom-performance'; assert.throws(() => summarizeNativeCamera(n), /invalid-native-receipt/);
  assert.throws(() => summarizeIOSImu('gyroscope', { x: 0, y: 0, z: 0, timestamp: 1 }, c('expo-js-performance', 2, 'receipt-only'), 'imu'), /invalid-ios-imu-receipt/);
});
