'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { createLocalFeaturePort, LOCAL_FEATURE_PROTOCOL } = require('./local-feature-port.cjs');
const epoch = 'authored-local-owner';
const metadata = readOrdinal => ({ readOrdinal, imageFrameId: 'authored-pixel-frame', pixelTransformId: 'authored-transform', width: 320, height: 240, beforeMs: 10 + readOrdinal * 10, afterMs: 11 + readOrdinal * 10 });
function result(readOrdinal, observations = [], state = 'observed') { return { protocol: 'visual-feature-observations-v1', streamId: epoch, inputReadAttempt: readOrdinal, state, observations, provenance: { epoch, frameId: 'authored-pixel-frame', imageTransformId: 'authored-transform', width: 320, height: 240, captureClock: null, presentationClock: null, mediaClock: null, nativeFrameId: null, callbackSequence: readOrdinal, callbackFrameId: `${epoch}:read-attempt-${readOrdinal}`, receiptClock: { id: 'expo-js-performance', epoch, unit: 'ms', semantics: 'receipt-only', value: 11 + readOrdinal * 10, acquisitionQualified: false } } }; }
const point = (featureId, x = 10) => ({ featureId, x, y: 20 });
function fixture(results, sink) {
  const values = []; let accepts = 0, resets = 0;
  class Adapter { accept() { return results[accepts++]; } reset() { resets++; } }
  const port = createLocalFeaturePort({ epoch, ObservationAdapter: Adapter, onFeatures(value) { values.push(value); if (sink) return sink(value); } });
  return { port, values, counts: () => ({ accepts, resets }) };
}
test('local DTO preserves adapter-supplied ID0 and owns immutable bounded copies', () => {
  const source = point(0), f = fixture([result(0, [source])]); assert.equal(f.port.deliver({}, metadata(0)), true);
  source.x = 99; const dto = f.values[0]; assert.equal(dto.protocol, LOCAL_FEATURE_PROTOCOL); assert.deepEqual(dto.features, [{ id: 0, point: [10, 20] }]);
  assert.throws(() => { dto.features[0].point[0] = 7; }, TypeError); assert.ok(Object.isFrozen(dto) && Object.isFrozen(dto.receiptClock));
  assert.equal(dto.captureTimestamp, null); assert.equal(dto.nativeFrameId, null); assert.equal(dto.receiptClock.semantics, 'receipt-only');
  assert.ok(!('pixels' in dto) && !('data' in dto) && !('intrinsics' in dto) && !('metricPose' in dto));
});
test('cap80 is accepted exactly while cap81 retires without truncation', () => {
  for (const count of [80, 81]) { const f = fixture([result(0, Array.from({ length: count }, (_, id) => point(id)))]); assert.equal(f.port.deliver({}, metadata(0)), count === 80); assert.equal(f.values.length, count === 80 ? 1 : 0); if (count === 80) assert.equal(f.values[0].features.length, 80); }
});
test('seeded and unknown emit empty features and missing identities cannot resurrect', () => {
  const f = fixture([result(0, [point(0)]), result(1, [], 'unknown'), result(2, [point(0)])]);
  assert.equal(f.port.deliver({}, metadata(0)), true); assert.equal(f.port.deliver({}, metadata(1)), true); assert.equal(f.port.deliver({}, metadata(2)), false);
  assert.equal(f.values[1].state, 'unknown'); assert.deepEqual(f.values[1].features, []);
  const seeded = fixture([result(0, [], 'seeded'), result(1, [point(1)])]); assert.equal(seeded.port.deliver({}, metadata(0)), true); assert.equal(seeded.port.deliver({}, metadata(1)), true);
});
test('retained delivery after close is inert and closes adapter once', () => {
  const f = fixture([result(0, [point(1)])]), retained = () => f.port.deliver({}, metadata(0)); f.port.close(); f.port.close(); assert.equal(retained(), false); assert.equal(f.values.length, 0); assert.deepEqual(f.counts(), { accepts: 0, resets: 1 });
});
test('reentrant delivery cannot queue or enter the adapter twice', () => {
  let f; f = fixture([result(0, [point(1)]), result(1, [point(1)])], () => { assert.equal(f.port.deliver({}, metadata(1)), false); });
  assert.equal(f.port.deliver({}, metadata(0)), false); assert.equal(f.values.length, 1); assert.deepEqual(f.counts(), { accepts: 1, resets: 1 });
});
test('throwing and asynchronous sinks retire only this optional local port', async () => {
  for (const sink of [() => { throw Error('authored-sink'); }, () => Promise.reject(Error('authored-async-sink'))]) { const f = fixture([result(0, [point(1)])], sink); assert.equal(f.port.deliver({}, metadata(0)), false); await Promise.resolve(); assert.equal(f.port.deliver({}, metadata(1)), false); assert.equal(f.values.length, 1); }
});
test('duplicate IDs, nonfinite points, foreign scope and read gaps fail closed', () => {
  for (const body of [result(0, [point(1), point(1)]), result(0, [point(1, NaN)]), { ...result(0), streamId: 'foreign' }]) { const f = fixture([body]); assert.equal(f.port.deliver({}, metadata(0)), false); assert.equal(f.values.length, 0); }
  const f = fixture([result(1, [point(1)])]); assert.equal(f.port.deliver({}, metadata(1)), false); assert.equal(f.values.length, 0);
});
test('receipt rollback and replaced pixel context cannot acquire a new local owner', () => {
  for (const changed of [{ ...metadata(1), beforeMs: 9 }, { ...metadata(1), pixelTransformId: 'foreign' }]) { const f = fixture([result(0, [point(1)]), result(1, [point(1)])]); assert.equal(f.port.deliver({}, metadata(0)), true); assert.equal(f.port.deliver({}, changed), false); assert.equal(f.values.length, 1); }
});
