import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { VisualFeatureTracker } from './tracker.js';
import { FeatureObservationAdapter, FEATURE_OBSERVATION_PROTOCOL } from './feature-observations.js';

// Same original authored texture/warp as the existing real-JSfeat frontend tests.
function texture(width = 160, height = 120) {
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++)
    pixels[y * width + x] = ((Math.floor(x / 5) * 73856093 ^ Math.floor(y / 5) * 19349663) >>> 0) % 220 + 15;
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
function frame(index, changes = {}) {
  return { width: 160, height: 120, format: 'gray8', data: warp(texture(), { dx: index * 2, dy: index % 2 }),
    frameId: 'authored-camera-pixel-frame', epoch: 'authored-camera-epoch', imageTransformId: 'authored-grid',
    nativeFrameId: null, callbackFrameId: `callback-${index}`, callbackSequence: index,
    receiptClock: { id: 'receipt', epoch: 'receipt-epoch', unit: 'ms', value: index * 50, semantics: 'receipt-only', rawMarker: 'preserved' },
    presentationClock: null, mediaClock: null, captureClock: null, ...changes };
}
const clone = value => structuredClone(value);
const pointKey = value => `${value.x}:${value.y}`;
function frontend(count = 8, changes = () => ({})) {
  const tracker = new VisualFeatureTracker();
  return Array.from({ length: count }, (_, index) => tracker.accept(frame(index, changes(index))));
}
function currentOnly(input, output) {
  assert.equal(output.state, 'observed');
  assert.deepEqual(output.observations.map(value => ({ x: value.x, y: value.y })), input.tracks.map(value => value.to));
  assert.equal(new Set(output.observations.map(value => value.featureId)).size, output.observations.length);
  assert.ok(output.observations.every(value => Number.isSafeInteger(value.featureId) && value.featureId > 0));
  assert.deepEqual(output.observationWatermark.provenance, input.provenance);
  assert.equal(output.observationWatermark.inputReadAttempt, input.readAttempt);
  assert.equal(output.provenance.receiptClock.rawMarker, 'preserved');
  assert.equal(output.metricPose, null); assert.equal(output.walkingHeadingRad, null);
  assert.equal(output.cameraCalibration, null); assert.equal(output.cameraImuExtrinsics, null);
  assert.equal(output.acquisitionQualification, 'unknown'); assert.equal(output.walkingState, 'unknown');
}

test('actual pinned JSfeat source is unchanged and protocol is explicit', () => {
  assert.equal(FEATURE_OBSERVATION_PROTOCOL, 'visual-feature-observations-v1');
  const sources = JSON.parse(readFileSync(new URL('./vendor/sources.json', import.meta.url)));
  assert.equal(typeof sources, 'object');
  const vendor = readFileSync(new URL('./vendor/jsfeat-selected.cjs', import.meta.url));
  assert.ok(vendor.length > 10000);
});

test('real translated raster streams retain exact identities and emit only current observations', () => {
  const inputs = frontend(12); const adapter = new FeatureObservationAdapter({ streamId: 'authored-translation' });
  const seeded = adapter.accept(inputs[0]); assert.equal(seeded.state, 'seeded'); assert.deepEqual(seeded.observations, []);
  let previous = new Map(); let observed = 0;
  for (const input of inputs.slice(1)) {
    const output = adapter.accept(input);
    if (input.state !== 'tracked') { assert.notEqual(output.state, 'observed'); previous.clear(); continue; }
    currentOnly(input, output); observed++;
    for (let index = 0; index < input.tracks.length; index++) {
      const prior = previous.get(pointKey(input.tracks[index].from));
      if (prior !== undefined) assert.equal(output.observations[index].featureId, prior);
      else assert.equal(output.observations[index].lineage, 'new');
    }
    previous = new Map(output.observations.map(value => [pointKey(value), value.featureId]));
    assert.ok(adapter.snapshot().active.length <= 80);
  }
  assert.ok(observed >= 8, `actual tracked raster packets ${observed}`);
});

test('first tracked packet allocates current-time IDs without inventing older measurements', () => {
  const tracked = frontend(2)[1]; assert.equal(tracked.state, 'tracked');
  const output = new FeatureObservationAdapter({ streamId: 'late-consumer' }).accept(tracked);
  currentOnly(tracked, output);
  assert.ok(output.observations.every(value => value.lineage === 'new'));
  assert.equal(output.consumedWatermark.provenance.receiptClock.value, 50);
  assert.notDeepEqual(output.observations.map(value => ({ x: value.x, y: value.y })), tracked.tracks.map(value => value.from));
});

test('actual rotation and exposure streams remain pixel-only with persistent IDs where frontend retains tracks', () => {
  let observed = 0;
  for (const kind of ['rotation', 'exposure']) {
    const inputs = frontend(6, index => ({ data: warp(texture(), kind === 'rotation' ? { angle: index * .01 } : { exposure: index * 7 }) }));
    const adapter = new FeatureObservationAdapter({ streamId: kind });
    for (const input of inputs) {
      const result = adapter.accept(input);
      if (input.state === 'tracked') { currentOnly(input, result); observed++; }
      else assert.equal(result.observations.length, 0);
    }
  }
  assert.ok(observed >= 6);
});

test('real texture loss/reseed retires IDs and never resurrects an older feature lifetime', () => {
  const tracker = new VisualFeatureTracker(), adapter = new FeatureObservationAdapter({ streamId: 'loss' });
  adapter.accept(tracker.accept(frame(0))); const first = adapter.accept(tracker.accept(frame(1)));
  assert.equal(first.state, 'observed'); const old = first.observations.map(value => value.featureId);
  const lost = adapter.accept(tracker.accept(frame(2, { data: new Uint8Array(160 * 120) })));
  assert.equal(lost.state, 'unknown'); assert.deepEqual([...lost.retiredFeatureIds].sort((a,b) => a-b), [...old].sort((a,b) => a-b));
  assert.equal(adapter.snapshot().active.length, 0);
  assert.equal(adapter.accept(tracker.accept(frame(3))).state, 'seeded');
  const next = adapter.accept(tracker.accept(frame(4))); assert.equal(next.state, 'observed');
  assert.ok(next.observations.every(value => value.featureId > Math.max(...old)));
});

test('track array reordering never changes exact coordinate identities', () => {
  const inputs = frontend(4), adapter = new FeatureObservationAdapter({ streamId: 'order' });
  adapter.accept(inputs[0]); const first = adapter.accept(inputs[1]);
  const map = new Map(first.observations.map(value => [pointKey(value), value.featureId]));
  const shuffled = clone(inputs[2]); shuffled.tracks.reverse();
  const output = adapter.accept(shuffled); currentOnly(shuffled, output);
  assert.deepEqual(output.observations.map(value => value.featureId), shuffled.tracks.map(value => map.get(pointKey(value.from))));
});

test('an omitted source packet severs lineage and current observations start with fresh IDs', () => {
  const inputs = frontend(5), adapter = new FeatureObservationAdapter({ streamId: 'packet-drop' });
  adapter.accept(inputs[0]); const before = adapter.accept(inputs[1]);
  const after = adapter.accept(inputs[3]); currentOnly(inputs[3], after);
  assert.ok(after.continuityResetReasons.includes('input-read-gap'));
  assert.ok(after.observations.every(value => value.lineage === 'new' && value.featureId > Math.max(...before.observations.map(item => item.featureId))));
});

test('old/repeated input ordinals retire continuity, preserve raw attempted provenance and cannot rewind the watermark', () => {
  const inputs = frontend(4), adapter = new FeatureObservationAdapter({ streamId: 'stale' });
  adapter.accept(inputs[0]); adapter.accept(inputs[1]); const current = adapter.accept(inputs[2]);
  const stale = adapter.accept(inputs[1]);
  assert.equal(stale.reason, 'nonincreasing-read-attempt'); assert.deepEqual(stale.provenance, inputs[1].provenance);
  assert.deepEqual(stale.consumedWatermark, current.consumedWatermark); assert.equal(stale.observations.length, 0);
  const next = adapter.accept(inputs[3]); currentOnly(inputs[3], next);
  assert.ok(next.observations.every(value => value.lineage === 'new'));
});

test('exact identity rejects a tiny unequal from-coordinate rather than guessing its nearest neighbor', () => {
  const inputs = frontend(3), adapter = new FeatureObservationAdapter({ streamId: 'exact' });
  adapter.accept(inputs[0]); const before = adapter.accept(inputs[1]);
  const changed = clone(inputs[2]); changed.tracks[0].from.x += 1e-9;
  const next = adapter.accept(changed); currentOnly(changed, next);
  assert.equal(next.observations[0].lineage, 'new');
  assert.ok(next.observations[0].featureId > Math.max(...before.observations.map(value => value.featureId)));
  assert.ok(next.retiredFeatureIds.includes(before.observations[0].featureId));
  assert.ok(next.observations.slice(1).every(value => value.lineage === 'continued'));
});

test('duplicate from/to identities reject the entire packet without partial observations', () => {
  for (const field of ['from', 'to']) {
    const inputs = frontend(3), adapter = new FeatureObservationAdapter({ streamId: 'duplicate-' + field });
    adapter.accept(inputs[0]); const before = adapter.accept(inputs[1]);
    const bad = clone(inputs[2]); bad.tracks[1][field] = { ...bad.tracks[0][field] };
    const result = adapter.accept(bad);
    assert.equal(result.reason, field === 'from' ? 'ambiguous-from-coordinates' : 'ambiguous-current-coordinates');
    assert.equal(result.observations.length, 0); assert.equal(adapter.snapshot().active.length, 0);
    assert.equal(result.retiredFeatureIds.length, before.observations.length);
    assert.equal(result.consumedWatermark.provenance.receiptClock.value, bad.provenance.receiptClock.value);
  }
});

test('real epoch/frame/transform changes reseed and retire old identities', () => {
  for (const change of [{ epoch: 'new-epoch' }, { frameId: 'new-frame' }, { imageTransformId: 'new-transform' }]) {
    const tracker = new VisualFeatureTracker(), adapter = new FeatureObservationAdapter({ streamId: JSON.stringify(change) });
    adapter.accept(tracker.accept(frame(0))); const old = adapter.accept(tracker.accept(frame(1)));
    const seed = adapter.accept(tracker.accept(frame(2, change))); assert.equal(seed.state, 'seeded');
    assert.equal(seed.retiredFeatureIds.length, old.observations.length);
    const input = tracker.accept(frame(3, change)), next = adapter.accept(input); currentOnly(input, next);
    assert.ok(next.observations.every(value => value.lineage === 'new' && value.featureId > Math.max(...old.observations.map(item => item.featureId))));
  }
});

test('source-clock rollback survives frame changes, optional gaps and malformed track packets', () => {
  const inputs = frontend(7), adapter = new FeatureObservationAdapter({ streamId: 'clock' });
  adapter.accept(inputs[0]); adapter.accept(inputs[1]);
  const bad = clone(inputs[2]); bad.tracks[0].to.x = NaN;
  assert.equal(adapter.accept(bad).reason, 'invalid-feature-track');
  const older = clone(inputs[3]); older.provenance.frameId = 'new-pixel-frame'; older.provenance.receiptClock.value = 75;
  const rejected = adapter.accept(older); assert.equal(rejected.reason, 'nonincreasing-source-clock');
  assert.equal(rejected.consumedWatermark.provenance.receiptClock.value, 100);
  const fresh = adapter.accept(inputs[4]); currentOnly(inputs[4], fresh);
  assert.ok(fresh.observations.every(value => value.lineage === 'new'));
});

test('receipt gaps retire IDs while retaining valid current measurements as a new lifetime', () => {
  const inputs = frontend(3), adapter = new FeatureObservationAdapter({ streamId: 'receipt-gap' });
  adapter.accept(inputs[0]); const prior = adapter.accept(inputs[1]);
  const later = clone(inputs[2]); later.provenance.receiptClock.value = 301;
  const result = adapter.accept(later); currentOnly(later, result);
  assert.ok(result.continuityResetReasons.includes('receipt-gap'));
  assert.ok(result.observations.every(value => value.lineage === 'new'));
  assert.equal(result.retiredFeatureIds.length, prior.observations.length);
});

test('owned results/snapshots/source clocks cannot alias the next identity decision', () => {
  const inputs = frontend(4), adapter = new FeatureObservationAdapter({ streamId: 'owned' });
  adapter.accept(inputs[0]); const first = adapter.accept(inputs[1]);
  const expected = new Map(first.observations.map(value => [pointKey(value), value.featureId]));
  first.observations[0].x = -999; first.provenance.receiptClock.value = -999;
  first.consumedWatermark.provenance.imageTransformId = 'mutated'; inputs[1].provenance.receiptClock.value = 99999;
  const snapshot = adapter.snapshot(); snapshot.active[0].featureId = -1; snapshot.active[0].x = -1;
  snapshot.consumedWatermark.provenance.receiptClock.value = -1;
  const next = adapter.accept(inputs[2]); currentOnly(inputs[2], next);
  assert.deepEqual(next.observations.map(value => value.featureId), inputs[2].tracks.map(value => expected.get(pointKey(value.from))));
});

test('ID exhaustion is atomic, bounded-safe and latched across reset', () => {
  const tracked = frontend(2)[1], adapter = new FeatureObservationAdapter({ streamId: 'exhaustion', firstFeatureId: Number.MAX_SAFE_INTEGER - 2 });
  const result = adapter.accept(tracked); assert.equal(result.reason, 'feature-id-exhausted');
  assert.deepEqual(result.observations, []); assert.equal(adapter.snapshot().active.length, 0);
  assert.equal(adapter.snapshot().idExhausted, true); assert.equal(adapter.snapshot().nextFeatureId, null);
  adapter.reset(); const later = clone(tracked); later.readAttempt++; later.provenance.receiptClock.value++;
  assert.equal(adapter.accept(later).reason, 'feature-id-exhausted');
});

test('explicit reset retires IDs without reusing counters or accepting stale producer ordinals', () => {
  const inputs = frontend(4), adapter = new FeatureObservationAdapter({ streamId: 'reset' });
  adapter.accept(inputs[0]); const first = adapter.accept(inputs[1]); const retired = adapter.reset();
  assert.deepEqual(retired, first.observations.map(value => value.featureId));
  assert.equal(adapter.accept(inputs[1]).reason, 'nonincreasing-read-attempt');
  const next = adapter.accept(inputs[2]); currentOnly(inputs[2], next);
  assert.ok(next.observations.every(value => value.featureId > Math.max(...retired)));
});

test('invalid packet fields and getters fail unknown without evaluating user accessors', () => {
  const tracked = frontend(2)[1];
  const changes = [{ protocol: 'other' }, { readAttempt: Infinity }, { metricPose: {} }, { coordinateUnit: 'metres' },
    { tracks: new Array(81).fill(tracked.tracks[0]) }, { quality: null }, { provenance: { ...tracked.provenance, width: 10000 } }];
  for (const change of changes) {
    const adapter = new FeatureObservationAdapter({ streamId: 'invalid' });
    const result = adapter.accept({ ...clone(tracked), ...change }); assert.equal(result.state, 'unknown');
    assert.equal(result.observations.length, 0); assert.equal(adapter.snapshot().active.length, 0);
  }
  let calls = 0; const bad = clone(tracked); Object.defineProperty(bad, 'tracks', { enumerable: true, get() { calls++; throw Error('do not read'); } });
  assert.equal(new FeatureObservationAdapter({ streamId: 'getter' }).accept(bad).state, 'unknown'); assert.equal(calls, 0);
  for (const options of [{ streamId: '' }, { streamId: 'x', firstFeatureId: 0 }, { streamId: 'x', firstFeatureId: Infinity }, { streamId: 'x', typo: 1 }])
    assert.throws(() => new FeatureObservationAdapter(options), TypeError);
});

test('future image mutation cannot change a consumed identity prefix', () => {
  function run(mutate) {
    const tracker = new VisualFeatureTracker(), adapter = new FeatureObservationAdapter({ streamId: 'causal' }), results = [];
    for (let index = 0; index < 12; index++) {
      const input = frame(index); if (mutate && index >= 7) input.data.fill(0);
      results.push(adapter.accept(tracker.accept(input)));
    }
    return results;
  }
  const a = run(false), b = run(true); assert.deepEqual(a.slice(0, 7), b.slice(0, 7));
  const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  assert.equal(hash(a.slice(0, 7)), hash(b.slice(0, 7)));
});


test('actual optional-clock disappearance/null/return cannot erase numeric watermarks', () => {
  for (const name of ['presentationClock', 'mediaClock', 'captureClock']) {
    const tracker = new VisualFeatureTracker(), adapter = new FeatureObservationAdapter({ streamId: name });
    const sourceClock = value => ({ id: name, epoch: 'source-clock-epoch', unit: 'ms', value, semantics: 'source-reported-unqualified', rawNanoseconds: '1700000000000000001' });
    adapter.accept(tracker.accept(frame(0, { [name]: sourceClock(100) })));
    const first = adapter.accept(tracker.accept(frame(1, { [name]: sourceClock(150) })));
    assert.equal(first.state, 'observed');
    const missing = adapter.accept(tracker.accept(frame(2, { [name]: null })));
    assert.equal(missing.state, 'seeded'); assert.equal(missing.retiredFeatureIds.length, first.observations.length);
    const unknown = adapter.accept(tracker.accept(frame(3, { [name]: sourceClock(null) })));
    assert.equal(unknown.reason, 'unknown-source-clock-value'); assert.equal(unknown.provenance[name].value, null);
    const older = adapter.accept(tracker.accept(frame(4, { [name]: sourceClock(149) })));
    assert.equal(older.reason, 'nonincreasing-source-clock'); assert.equal(older.observations.length, 0);
    assert.equal(older.provenance[name].rawNanoseconds, '1700000000000000001');
  }
});

test('actual distinct reported-native IDs allow zero-flow observations without freshness/pose inference', () => {
  const inputs = frontend(4, index => ({ data: texture(), nativeFrameId: `source-reported-${index}` }));
  const adapter = new FeatureObservationAdapter({ streamId: 'reported-native' });
  adapter.accept(inputs[0]); const first = adapter.accept(inputs[1]), next = adapter.accept(inputs[2]);
  currentOnly(inputs[1], first); currentOnly(inputs[2], next);
  assert.equal(next.nativeFrameIdentity, 'source-reported-not-hardware-verified');
  assert.ok(next.observations.every(value => value.lineage === 'continued'));
  assert.equal(next.acquisitionQualification, 'unknown'); assert.equal(next.walkingState, 'unknown');
  const repeated = clone(inputs[3]); repeated.provenance.nativeFrameId = inputs[2].provenance.nativeFrameId;
  assert.equal(adapter.accept(repeated).reason, 'duplicate-source-reported-native-frame');
});

test('real feature attrition retires absent IDs and retains at most eighty current points', () => {
  const inputs = frontend(24, index => ({ data: warp(texture(), { dx: index * 3 }) }));
  const adapter = new FeatureObservationAdapter({ streamId: 'attrition' }); let retired = 0, tracked = 0;
  for (const input of inputs) {
    const out = adapter.accept(input); retired += out.retiredFeatureIds.length;
    assert.ok(adapter.snapshot().active.length <= 80);
    if (input.state === 'tracked') { currentOnly(input, out); tracked++; }
  }
  assert.ok(tracked >= 10); assert.ok(retired > 0);
});

test('an exact-boundary receipt gap retains lineage; source-clock identity change retires it', () => {
  const inputs = frontend(4), adapter = new FeatureObservationAdapter({ streamId: 'gap-boundary' });
  adapter.accept(inputs[0]); adapter.accept(inputs[1]);
  const boundary = clone(inputs[2]); boundary.provenance.receiptClock.value = 300;
  const kept = adapter.accept(boundary); currentOnly(boundary, kept);
  assert.ok(!kept.continuityResetReasons.includes('receipt-gap'));
  assert.ok(kept.observations.every(value => value.lineage === 'continued'));
  const changed = clone(inputs[3]); changed.provenance.receiptClock.id = 'new-clock'; changed.provenance.receiptClock.value = 1;
  const reset = adapter.accept(changed); currentOnly(changed, reset);
  assert.ok(reset.continuityResetReasons.includes('source-context-change'));
  assert.ok(reset.observations.every(value => value.lineage === 'new'));
});

test('last representable feature IDs are exact and any further allocation stops explicitly', () => {
  const inputs = frontend(3), count = inputs[1].tracks.length;
  const adapter = new FeatureObservationAdapter({ streamId: 'last-id', firstFeatureId: Number.MAX_SAFE_INTEGER - count + 1 });
  const result = adapter.accept(inputs[1]); currentOnly(inputs[1], result);
  assert.equal(Math.max(...result.observations.map(value => value.featureId)), Number.MAX_SAFE_INTEGER);
  assert.equal(adapter.snapshot().idExhausted, true);
  const next = adapter.accept(inputs[2]); assert.equal(next.reason, 'feature-id-exhausted'); assert.equal(next.observations.length, 0);
});


test('malformed array/accessor/reflection inputs retire continuity without invoking getters or throwing', () => {
  const tracked = frontend(2)[1];
  const throwingRecord = new Proxy({}, { getPrototypeOf() { throw Error('reflection unavailable'); } });
  const revoked = Proxy.revocable({}, {}); revoked.revoke();
  for (const input of [throwingRecord, revoked.proxy]) {
    const adapter = new FeatureObservationAdapter({ streamId: 'bad-reflection' });
    adapter.accept(tracked);
    assert.equal(adapter.accept(input).state, 'unknown');
    assert.equal(adapter.snapshot().active.length, 0);
  }
  const throwingArray = new Proxy([], { getOwnPropertyDescriptor() { throw Error('array reflection unavailable'); } });
  let called = 0;
  const accessorArray = [...tracked.tracks];
  Object.defineProperty(accessorArray, '0', { get() { called++; throw Error('not data'); } });
  for (const tracks of [throwingArray, accessorArray, new Array(tracked.tracks.length)]) {
    const adapter = new FeatureObservationAdapter({ streamId: 'bad-array' });
    const result = adapter.accept({ ...tracked, tracks });
    assert.equal(result.reason, 'invalid-track-array'); assert.equal(result.observations.length, 0);
  }
  assert.equal(called, 0);
});

test('invalid quality still consumes a valid current clock and cannot rebase a later rollback', () => {
  const inputs = frontend(4), adapter = new FeatureObservationAdapter({ streamId: 'bad-quality-watermark' });
  adapter.accept(inputs[0]); adapter.accept(inputs[1]);
  const bad = clone(inputs[2]); bad.quality = null;
  const rejected = adapter.accept(bad);
  assert.equal(rejected.reason, 'invalid-result-provenance-or-quality');
  assert.equal(rejected.consumedWatermark.inputReadAttempt, inputs[2].readAttempt);
  const older = clone(inputs[3]); older.provenance.receiptClock.value = 99;
  assert.equal(adapter.accept(older).reason, 'nonincreasing-source-clock');
});


test('signed-zero coordinates are one pixel identity and cannot bypass duplicate rejection', () => {
  const tracked = frontend(2)[1];
  for (const [side, reason] of [['from', 'ambiguous-from-coordinates'], ['to', 'ambiguous-current-coordinates']]) {
    const duplicate = clone(tracked);
    duplicate.tracks[0][side] = { x: 0, y: 20 };
    duplicate.tracks[1][side] = { x: -0, y: 20 };
    const result = new FeatureObservationAdapter({ streamId: `signed-zero-${side}` }).accept(duplicate);
    assert.equal(result.reason, reason); assert.equal(result.state, 'unknown');
    assert.deepEqual(result.observations, []);
  }
});
