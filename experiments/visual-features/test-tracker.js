import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { VisualFeatureTracker, VISUAL_FEATURE_CONFIG } from './tracker.js';
import cv from './vendor/jsfeat-selected.cjs';

function texture(width = 160, height = 120) {
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    // Deterministic textured blocks, not a photographed scene or a learned pattern.
    pixels[y * width + x] = ((Math.floor(x / 5) * 73856093 ^ Math.floor(y / 5) * 19349663) >>> 0) % 220 + 15;
  }
  return pixels;
}
function warp(pixels, { width = 160, height = 120, dx = 0, dy = 0, angle = 0, exposure = 0 } = {}) {
  const out = new Uint8Array(width * height), cx = width / 2, cy = height / 2;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const tx = x - cx - dx, ty = y - cy - dy;
    const sx = Math.round(Math.cos(angle) * tx + Math.sin(angle) * ty + cx);
    const sy = Math.round(-Math.sin(angle) * tx + Math.cos(angle) * ty + cy);
    out[y * width + x] = sx >= 0 && sy >= 0 && sx < width && sy < height ? Math.max(0, Math.min(255, pixels[sy * width + sx] + exposure)) : 0;
  }
  return out;
}
const clock = (value, id = 'receipt', unit = 'ms') => ({ id, epoch: 'clock-epoch', value, unit, semantics: 'receipt-only' });
function frame(data = texture(), changes = {}) {
  return { width: 160, height: 120, format: 'gray8', data, frameId: 'authored-camera-device', epoch: 'source-epoch',
    imageTransformId: 'authored-pixel-axes', receiptClock: clock(0), captureClock: null, presentationClock: null,
    mediaClock: null, nativeFrameId: null, ...changes };
}
const at = (value, data = texture(), changes = {}) => frame(data, { receiptClock: clock(value), ...changes });
function pair(second, options = {}) {
  const tracker = new VisualFeatureTracker();
  const first = tracker.accept(at(0, texture(), options));
  const next = tracker.accept(at(50, second, options));
  return { tracker, first, next };
}
const aggregate = { protocolSha256: createHash('sha256').update(readFileSync(new URL('protocol.md', import.meta.url))).digest('hex'), controls: [] };
function recordControl(name, result, extra = {}) {
  aggregate.controls.push({ name, state: result.state, reason: result.reason, quality: result.quality, ...extra });
}

test('fixed protocol hash and actual upstream functions, not mocked feature calls', () => {
  assert.equal(aggregate.protocolSha256, 'aaa77d1e6bd5f0913c7f8e75d1bf9389249b15c7e16089847fa21dbff2445435');
  assert.equal(typeof cv.fast_corners.detect, 'function'); assert.equal(typeof cv.optical_flow_lk.track, 'function');
  assert.ok(Object.isFrozen(VISUAL_FEATURE_CONFIG));
});
test('textured translation uses actual FAST and forward/backward LK, with unknown acquisition and no pose', () => {
  const { first, next } = pair(warp(texture(), { dx: 3, dy: 2 }));
  assert.equal(first.state, 'seeded'); assert.equal(next.state, 'tracked');
  assert.ok(first.quality.seeded <= 80); assert.ok(next.quality.retained >= 8);
  const errors = next.tracks.map(t => Math.hypot(t.to.x - t.from.x - 3, t.to.y - t.from.y - 2));
  const median = [...errors].sort((a, b) => a - b)[Math.floor(errors.length / 2)];
  assert.ok(median < .25, `authored translation median ${median}`);
  assert.equal(next.acquisitionQualification, 'unknown'); assert.equal(next.nativeFrameIdentity, 'unknown');
  assert.equal(next.metricPose, null); assert.equal(next.walkingHeadingRad, null); assert.equal(next.walkingState, 'unknown');
  recordControl('translation_3_2_pixels', next, { medianAuthoredPixelResidual: median });
});
test('rotation and exposure controls report actual retention without promoting image change to walking', () => {
  for (const [name, data] of [['rotation_0.03_rad', warp(texture(), { angle: .03 })], ['exposure_plus_20', warp(texture(), { exposure: 20 })]]) {
    const { next } = pair(data);
    assert.ok(['tracked', 'unknown'].includes(next.state));
    assert.equal(next.walkingState, 'unknown'); assert.equal(next.metricPose, null);
    recordControl(name, next);
  }
});
test('same pixels without native identity cannot establish a fresh captured frame', () => {
  const { tracker, next } = pair(texture());
  assert.equal(next.state, 'unknown'); assert.equal(next.reason, 'repeated-pixels-capture-freshness-unknown');
  assert.equal(tracker.previous, null); recordControl('same_pixels_native_identity_unknown', next);
});
test('static textured pixels with distinct source-reported native IDs yield zero flow, not stationary truth', () => {
  const tracker = new VisualFeatureTracker(); tracker.accept(at(0, texture(), { nativeFrameId: 'native-1' }));
  const next = tracker.accept(at(50, texture(), { nativeFrameId: 'native-2' }));
  assert.equal(next.state, 'tracked'); assert.equal(next.walkingState, 'unknown');
  assert.ok(next.tracks.every(t => Math.hypot(t.to.x - t.from.x, t.to.y - t.from.y) < .01));
  assert.equal(next.nativeFrameIdentity, 'source-reported-not-hardware-verified'); recordControl('reported_distinct_native_frames_static_pixels', next);
});
test('callback identities are retained as observations, not coordinate-frame or native-capture identities', () => {
  const tracker = new VisualFeatureTracker();
  tracker.accept(at(0, texture(), { callbackFrameId: 'callback-1', callbackSequence: 1 }));
  const next = tracker.accept(at(50, warp(texture(), { dx: 2 }), { callbackFrameId: 'callback-2', callbackSequence: 2 }));
  assert.equal(next.state, 'tracked'); assert.equal(next.nativeFrameIdentity, 'unknown');
  assert.equal(next.provenance.callbackFrameId, 'callback-2'); assert.equal(next.provenance.callbackSequence, 2);
  assert.equal(next.provenance.frameId, 'authored-camera-device');
});

test('duplicate source-reported native ID invalidates tracks even if pixels change', () => {
  const tracker = new VisualFeatureTracker(); tracker.accept(at(0, texture(), { nativeFrameId: 'same' }));
  const output = tracker.accept(at(50, warp(texture(), { dx: 3 }), { nativeFrameId: 'same' }));
  assert.equal(output.reason, 'duplicate-source-reported-native-frame'); assert.equal(tracker.previous, null);
});
test('RGBA and padded rows use actual grayscale conversion and owned image storage', () => {
  const width = 160, height = 120, stride = width * 4 + 12, rgba = new Uint8Array(stride * height);
  const gray = texture();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * stride + 4 * x, g = gray[y * width + x]; rgba.set([g, g, g, 255], i);
  }
  const tracker = new VisualFeatureTracker(); const result = tracker.accept(frame(rgba, { format: 'rgba8', stride }));
  assert.equal(result.state, 'seeded'); assert.deepEqual(Array.from(tracker.previous.gray.slice(0, width * height)), Array.from(gray));
  rgba.fill(0); assert.notEqual(tracker.previous.gray[0], 0);
  const colored = new Uint8Array(width * height * 4);
  for (let i = 0; i < gray.length; i++) colored.set([gray[i], Math.floor(gray[i] / 2), 255 - gray[i], 255], 4 * i);
  const reference = new cv.matrix_t(width, height, cv.U8_t | cv.C1_t); cv.imgproc.grayscale(colored, width, height, reference);
  const coloredTracker = new VisualFeatureTracker();
  assert.equal(coloredTracker.accept(frame(colored, { format: 'rgba8' })).state, 'seeded');
  assert.deepEqual(Array.from(coloredTracker.previous.gray), Array.from(reference.data));
  const color = new Uint8Array(width * height * 4); for (let i = 0; i < color.length; i += 4) color.set([255, 0, 0, 255], i);
  const expected = new cv.matrix_t(width, height, cv.U8_t | cv.C1_t); cv.imgproc.grayscale(color, width, height, expected);
  assert.ok(expected.data[0] > 0 && expected.data[0] < 255);
});
test('textureless frames fail unknown and quality loss clears all features before reseeding', () => {
  const blank = new Uint8Array(160 * 120); const tracker = new VisualFeatureTracker();
  assert.equal(tracker.accept(at(0, blank)).reason, 'insufficient-seed-features');
  tracker.accept(at(50)); const lost = tracker.accept(at(100, blank));
  assert.equal(lost.state, 'unknown'); assert.equal(tracker.previous, null);
  const resumed = tracker.accept(at(150)); assert.equal(resumed.state, 'seeded');
  recordControl('texture_removed', lost);
});
test('source epoch/frame/transform/dimension and clock context changes reseed instead of crossing frames', () => {
  for (const change of [{ epoch: 'new' }, { frameId: 'new' }, { imageTransformId: 'new' },
    { width: 128, height: 96, data: texture(128, 96) }, { receiptClock: clock(50, 'new-clock') }]) {
    const tracker = new VisualFeatureTracker(); tracker.accept(at(0));
    const result = tracker.accept(at(50, texture(), change)); assert.equal(result.state, 'seeded'); assert.equal(result.tracks.length, 0);
  }
});
test('gap, clock rollback and malformed input clear history while preserving time watermarks', () => {
  for (const [bad, reason] of [[at(261), 'receipt-gap'], [at(0), 'nonincreasing-source-clock'], [at(-1), 'invalid-clock-contract'],
    [at(50, new Uint8Array(2)), 'invalid-pixel-buffer'], [at(50, texture(), { receiptClock: clock(Infinity) }), 'invalid-clock-contract']]) {
    const tracker = new VisualFeatureTracker(); tracker.accept(at(10));
    const result = tracker.accept(bad); assert.equal(result.reason, reason); assert.equal(tracker.previous, null);
  }
});
test('receipt gap boundary and rollback watermark are enforced without padding frames', () => {
  const tracker = new VisualFeatureTracker(); tracker.accept(at(10));
  assert.equal(tracker.accept(at(260, warp(texture(), { dx: 1 }))).state, 'tracked');
  assert.equal(tracker.accept(at(259, warp(texture(), { dx: 2 }))).reason, 'nonincreasing-source-clock');
  assert.equal(tracker.accept(at(258)).reason, 'nonincreasing-source-clock');
  assert.equal(tracker.accept(at(261)).state, 'seeded');
});

test('optional media, presentation and source-reported capture clocks are distinct and cannot rewind', () => {
  for (const name of ['mediaClock', 'presentationClock', 'captureClock']) {
    const tracker = new VisualFeatureTracker(); tracker.accept(at(0, texture(), { [name]: clock(100, name) }));
    const result = tracker.accept(at(50, warp(texture(), { dx: 1 }), { [name]: clock(99, name) }));
    assert.equal(result.reason, 'nonincreasing-source-clock'); assert.equal(tracker.previous, null);
  }
  const { next } = pair(warp(texture(), { dx: 1 }), { captureClock: clock(100000, 'capture'), mediaClock: clock(1, 'media', 's') });
  assert.equal(next.provenance.captureClock.value, 100000); assert.equal(next.provenance.receiptClock.value, 50);
  assert.equal(next.acquisitionQualification, 'unknown');
});
test('unknown optional clock values cannot bridge a numeric rollback', () => {
  for (const name of ['mediaClock', 'presentationClock', 'captureClock']) {
    const tracker = new VisualFeatureTracker();
    tracker.accept(at(0, texture(), { [name]: clock(100, name) }));
    const interrupted = tracker.accept(at(50, warp(texture(), { dx: 1 }), { [name]: { ...clock(100, name), value: null } }));
    assert.equal(interrupted.state, 'unknown'); assert.equal(interrupted.reason, 'unknown-source-clock-value');
    assert.equal(tracker.previous, null);
    const older = tracker.accept(at(100, warp(texture(), { dx: 2 }), { [name]: clock(99, name) }));
    assert.equal(older.reason, 'nonincreasing-source-clock'); assert.equal(tracker.previous, null);
  }
});
test('disappearing optional clock identity reseeds but cannot erase its numeric watermark', () => {
  for (const missing of [null, undefined]) {
    const tracker = new VisualFeatureTracker();
    tracker.accept(at(0, texture(), { captureClock: clock(100, 'capture') }));
    const interrupted = tracker.accept(at(50, warp(texture(), { dx: 1 }), { captureClock: missing }));
    assert.equal(interrupted.state, 'seeded'); assert.equal(interrupted.tracks.length, 0);
    const older = tracker.accept(at(100, warp(texture(), { dx: 2 }), { captureClock: clock(99, 'capture') }));
    assert.equal(older.reason, 'nonincreasing-source-clock'); assert.equal(tracker.previous, null);
  }
});
test('valid receipt time advances even when a malformed pixel buffer is rejected', () => {
  const tracker = new VisualFeatureTracker(); tracker.accept(at(100));
  assert.equal(tracker.accept(at(200, new Uint8Array(2))).reason, 'invalid-pixel-buffer');
  assert.equal(tracker.previous, null);
  assert.equal(tracker.accept(at(150, warp(texture(), { dx: 1 }))).reason, 'nonincreasing-source-clock');
  assert.equal(tracker.previous, null);
  assert.equal(tracker.accept(at(201, warp(texture(), { dx: 2 }))).state, 'seeded');
});
test('causal prefixes/snapshots and clock provenance do not mutate after future frames or caller changes', () => {
  const input = at(0); const tracker = new VisualFeatureTracker(); const seed = tracker.accept(input);
  const next = tracker.accept(at(50, warp(texture(), { dx: 2 })));
  const saved = structuredClone([seed, next]); input.receiptClock.value = 999;
  tracker.accept(at(100, warp(texture(), { dx: 4 })));
  assert.deepEqual([seed, next], saved);
  const fresh = new VisualFeatureTracker(); assert.deepEqual(fresh.accept(at(0)), seed);
  assert.deepEqual(fresh.accept(at(50, warp(texture(), { dx: 2 }))), next);
});
test('invalid identities/dimensions/formats/buffers reject before upstream code', () => {
  for (const changes of [{ width: NaN }, { height: 10 }, { width: 10000 }, { format: 'jpeg' }, { epoch: '' },
    { frameId: null }, { imageTransformId: '' }, { stride: 10 }, { data: [] }, { nativeFrameId: 5 },
    { receiptClock: null }, { captureClock: { id: 'x', epoch: 'y', value: NaN, unit: 's' } }]) {
    const tracker = new VisualFeatureTracker(); tracker.accept(at(0));
    const result = tracker.accept(at(50, texture(), changes)); assert.equal(result.state, 'unknown'); assert.equal(tracker.previous, null);
  }
});
test('prior upstream scratch contents cannot change a newly seeded causal prefix', () => {
  const expected = new VisualFeatureTracker().accept(at(0));
  const nodes = [];
  for (let i = 0; i < 20; i++) { const node = cv.cache.get_buffer(20000); node.u8.fill(255); nodes.push(node); }
  for (const node of nodes) cv.cache.put_buffer(node);
  assert.deepEqual(new VisualFeatureTracker().accept(at(0)), expected);
});

test('bounded retained state has one image/pyramid and at most eighty points, reset discards it', () => {
  const tracker = new VisualFeatureTracker();
  for (let i = 0; i < 20; i++) tracker.accept(at(i * 50, warp(texture(), { dx: i % 5 }), { nativeFrameId: `reported-${i}` }));
  assert.ok(tracker.previous === null || tracker.previous.points.length <= 80);
  assert.deepEqual(Object.keys(tracker).sort(), ['clocks', 'context', 'lastNativeFrameId', 'previous', 'readAttempt', 'watermarks']);
  tracker.reset(); assert.equal(tracker.previous, null); assert.equal(tracker.clocks, null); assert.deepEqual(tracker.watermarks, {});
});
test.after(() => {
  writeFileSync(new URL('authored-results.json', import.meta.url), JSON.stringify(aggregate, null, 2) + '\n');
});
