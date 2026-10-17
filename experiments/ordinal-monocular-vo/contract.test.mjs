import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOrdinalFrameOwner } from './contract.mjs';
import { CONFIG, frame, scene } from './fixtures.mjs';

test('owns feature/model memory and preserves feature/read ordinal zero', () => {
  const owner = createOrdinalFrameOwner(CONFIG), packet = frame(owner.modelKey, scene().anchor), result = owner.accept(packet);
  packet.features[0].point[0] = 0; packet.features[0].id = 111;
  assert.equal(result.features[0].id, 0); assert.equal(result.readOrdinal, 0); assert.notEqual(result.features[0].point[0], 0);
  assert.ok(Object.isFrozen(result.features[0].point)); assert.ok(Object.isFrozen(owner.model.K));
  assert.equal(result.captureClock, null); assert.equal(result.nativeFrameId, null);
});
for (const key of ['epoch', 'ownerEpoch', 'imageFrameId', 'processingImplementationSha256', 'pixelTransformId', 'modelKey', 'axes']) {
  test(`refuses a foreign current ${key} and keeps the owner retired`, () => {
    const owner = createOrdinalFrameOwner(CONFIG), p = frame(owner.modelKey, scene().anchor); p[key] = 'foreign';
    assert.throws(() => owner.accept(p)); assert.equal(owner.snapshot().retired, true);
    assert.throws(() => owner.accept(frame(owner.modelKey, scene().anchor)));
  });
}
for (const key of ['captureClock', 'rawCaptureTimestampNs', 'nativeFrameId', 'sourceCameraOrdinal']) {
  test(`never substitutes software order into ${key}`, () => {
    const owner = createOrdinalFrameOwner(CONFIG), p = frame(owner.modelKey, scene().anchor); p[key] = key === 'captureClock' ? { value: 0 } : 0;
    assert.throws(() => owner.accept(p), /invented-capture/);
  });
}
test('request sequence and read order cannot replay a committed input', () => {
  const owner = createOrdinalFrameOwner(CONFIG), p = frame(owner.modelKey, scene().anchor); owner.accept(p);
  assert.throws(() => owner.accept(p), /order-conflict/); assert.equal(owner.snapshot().acceptedRequests, 1);
});
test('a feature ID removed from a current frame cannot resurrect as the same lineage', () => {
  const owner = createOrdinalFrameOwner(CONFIG), s = scene(); owner.accept(frame(owner.modelKey, s.anchor));
  owner.accept(frame(owner.modelKey, s.current.slice(1), 2));
  assert.throws(() => owner.accept(frame(owner.modelKey, s.current, 3)), /retired-feature-id-reused/);
  assert.equal(owner.snapshot().retired, true);
});
test('skips need exact explicit software read-attempt accounting', () => {
  const owner = createOrdinalFrameOwner(CONFIG), p = frame(owner.modelKey, scene().anchor, 1, 3);
  assert.throws(() => owner.accept(p), /order-conflict/);
  const fresh = createOrdinalFrameOwner(CONFIG); p.skippedReadAttempts = 3;
  assert.equal(fresh.accept(p).readOrdinal, 3); assert.equal(fresh.snapshot().acceptedRequests, 1);
});
test('does not invoke accessors or accept unknown asserted authority fields', () => {
  const owner = createOrdinalFrameOwner(CONFIG), p = frame(owner.modelKey, scene().anchor); let called = false;
  Object.defineProperty(p.features[0], 'point', { get() { called = true; return [1, 1]; } });
  assert.throws(() => owner.accept(p)); assert.equal(called, false);
  const other = createOrdinalFrameOwner(CONFIG), q = frame(other.modelKey, scene().anchor); q.sourceVerified = true;
  assert.throws(() => other.accept(q), /exact-data-fields/);
});
test('rejects duplicate feature identities, nonfinite values and changed dimensions', () => {
  for (const mutate of [p => { p.features[1].id = 0; }, p => { p.features[0].point[0] = NaN; }, p => { p.width = 320; }]) {
    const owner = createOrdinalFrameOwner(CONFIG), p = frame(owner.modelKey, scene().anchor); mutate(p); assert.throws(() => owner.accept(p));
  }
});
test('receipt rollback is a software error, not an acquired-frame timestamp', () => {
  const owner = createOrdinalFrameOwner(CONFIG); owner.accept(frame(owner.modelKey, scene().anchor));
  const p = frame(owner.modelKey, scene().current, 2); p.receipt.beforeMs = 1;
  assert.throws(() => owner.accept(p), /software-receipt-conflict/);
});
test('wrong independently declared K cannot be hidden behind an old model key', () => {
  const first = createOrdinalFrameOwner(CONFIG), model = { ...CONFIG.model, K: [500, 0, 320, 0, 510, 240, 0, 0, 1] };
  const other = createOrdinalFrameOwner({ ...CONFIG, model }); assert.notEqual(first.modelKey, other.modelKey);
  assert.throws(() => other.accept(frame(first.modelKey, scene().anchor)), /context-conflict/);
});
test('rejects invalid declaration geometry instead of making up K', () => {
  assert.throws(() => createOrdinalFrameOwner({ ...CONFIG, model: { ...CONFIG.model, K: [0, 0, 320, 0, 410, 240, 0, 0, 1] } }), /intrinsics/);
});
test('feature bound and explicit close do not leave an active owner', () => {
  const owner = createOrdinalFrameOwner(CONFIG), p = frame(owner.modelKey, scene().anchor);
  p.features = Array.from({ length: 81 }, (_, i) => ({ id: i, point: [i, 1] }));
  assert.throws(() => owner.accept(p), /array-bound/);
  const fresh = createOrdinalFrameOwner(CONFIG); fresh.close(); assert.throws(() => fresh.accept(frame(fresh.modelKey, [])), /retired/);
});
