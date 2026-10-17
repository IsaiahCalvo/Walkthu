import test from 'node:test';
import assert from 'node:assert/strict';
import { createMonotonicFeatureLineage, LINEAGE_CONTRACT } from './lineage.mjs';
const make = (options = {}) => createMonotonicFeatureLineage({ scopeKey: 'owner:model', contract: LINEAGE_CONTRACT, ...options });
const accept = (ledger, sequence, ids, scopeKey = 'owner:model') => ledger.accept({ scopeKey, sequence, ids });

test('explicit monotonic contract is required; arbitrary-ID original contract is separate', () => {
  assert.throws(() => createMonotonicFeatureLineage({ scopeKey: 's' }));
  assert.throws(() => make({ contract: 'arbitrary' }));
});
test('ID0 and unsorted newly minted IDs commit atomically', () => {
  const l = make(); const r = accept(l, 1, [7, 0, 3]);
  assert.equal(r.status, 'accepted'); assert.equal(r.mintHighWater, 7); assert.deepEqual(r.aliveIds, [7, 0, 3]);
});
test('existing low IDs can persist alongside unsorted new IDs', () => {
  const l = make(); accept(l, 1, [0, 5]);
  const r = accept(l, 3, [8, 0, 7]); assert.equal(r.status, 'accepted'); assert.equal(r.mintHighWater, 8);
});
test('empty frame retires all alive IDs but preserves high water', () => {
  const l = make(); accept(l, 1, [0, 5]); const r = accept(l, 2, []);
  assert.equal(r.status, 'accepted'); assert.equal(r.aliveCount, 0); assert.equal(r.mintHighWater, 5);
});
test('resurrection after empty is fatal and cannot be repaired by a new ID', () => {
  const l = make(); accept(l, 1, [0]); accept(l, 2, []);
  assert.equal(accept(l, 3, [0]).status, 'lost'); assert.equal(accept(l, 4, [1]).status, 'lost');
});
test('disappeared ID cannot return while another survives', () => {
  const l = make(); accept(l, 1, [0, 1]); accept(l, 2, [1]); assert.equal(accept(l, 3, [0, 1]).reason, 'retired-or-late-old-id');
});
test('never-seen ID below high water is also inadmissible', () => {
  const l = make(); accept(l, 1, [10]); assert.equal(accept(l, 2, [9, 10]).status, 'lost');
});
test('failed whole-frame validation never commits a partial high water or sequence', () => {
  const l = make(); accept(l, 1, [5]); const r = accept(l, 2, [100, 4]);
  assert.equal(r.status, 'lost'); assert.equal(r.mintHighWater, 5); assert.equal(r.lastSequence, 1); assert.equal(r.acceptedFrames, 1);
});
test('duplicate IDs are fatal', () => assert.equal(accept(make(), 1, [0, 0]).reason, 'duplicate-id'));
test('foreign scope is sticky and cannot reset owner identity', () => {
  const l = make(); assert.equal(accept(l, 1, [], 'foreign').status, 'lost'); assert.equal(accept(l, 1, []).status, 'lost');
});
test('sequence must increase but gaps are not invented frame loss', () => {
  const l = make(); assert.equal(accept(l, 5, [0]).status, 'accepted'); assert.equal(accept(l, 10, [0]).status, 'accepted');
  assert.equal(accept(l, 10, [0]).reason, 'sequence-not-increasing');
});
test('frame lifetime cap is exact and cannot be reset', () => {
  const l = make({ maxFrames: 2 }); accept(l, 1, []); accept(l, 2, []);
  assert.equal(accept(l, 3, []).reason, 'frame-lifetime-cap'); assert.equal(l.snapshot().acceptedFrames, 2);
});
test('alive cap is exact without dropping excess observations', () => {
  const l = make({ maxAlive: 2 }); assert.equal(accept(l, 1, [0, 1, 2]).status, 'lost'); assert.equal(l.snapshot().acceptedFrames, 0);
});
test('integer bounds reject negatives, unsafe numbers, fractions and unknown IDs', () => {
  for (const value of [-1, Number.MAX_SAFE_INTEGER + 1, 1.5, NaN, Infinity, '1', null]) assert.equal(accept(make(), 1, [value]).status, 'lost');
});
test('safe-integer ceiling is declared independently of the old 31-bit frame owner', () => {
  const l = make(); assert.equal(accept(l, 1, [2147483648, Number.MAX_SAFE_INTEGER]).status, 'accepted');
  assert.equal(l.snapshot().idSpaceExhausted, true);
});
test('exhausted mint space permits survivors, never overflow or reappearance', () => {
  const l = make({ maxId: 2 }); accept(l, 1, [2]); assert.equal(accept(l, 2, [2]).status, 'accepted');
  accept(l, 3, []); assert.equal(accept(l, 4, [2]).status, 'lost');
  assert.equal(accept(make({ maxId: 2 }), 1, [3]).status, 'lost');
});
test('caller array mutation cannot rewrite committed alive membership', () => {
  const l = make(); const ids = [0, 2]; const r = accept(l, 1, ids); ids[0] = 100;
  assert.deepEqual(l.snapshot().aliveIds, [0, 2]); assert.ok(Object.isFrozen(r)); assert.ok(Object.isFrozen(r.aliveIds));
});
test('snapshot mutation cannot modify ledger state', () => {
  const l = make(); accept(l, 1, [0]); assert.throws(() => l.snapshot().aliveIds.push(1)); assert.equal(l.snapshot().aliveCount, 1);
});
test('accessor and sparse ID arrays are rejected without invoking callbacks', () => {
  let calls = 0; const ids = [0]; Object.defineProperty(ids, '0', { get() { calls++; return 0; } });
  assert.equal(accept(make(), 1, ids).status, 'lost'); assert.equal(calls, 0);
  assert.equal(accept(make(), 1, new Array(1)).status, 'lost');
});
test('accessor packet fields and caller verification flags cannot appoint authority', () => {
  let calls = 0; const p = { scopeKey: 'owner:model', sequence: 1, get ids() { calls++; return []; } };
  assert.equal(make().accept(p).status, 'lost'); assert.equal(calls, 0);
  assert.equal(make().accept({ scopeKey: 'owner:model', sequence: 1, ids: [], verified: true }).status, 'lost');
});
test('full scope of4096 units is compared exactly and never truncated', () => {
  const key = 'x'.repeat(4096); const l = make({ scopeKey: key }); assert.equal(accept(l, 1, [0], key).status, 'accepted');
  assert.equal(accept(l, 2, [0], key.slice(0, -1) + 'y').status, 'lost'); assert.throws(() => make({ scopeKey: key + 'x' }));
});
test('source failure clears alive state and remains sticky across close and accepts', () => {
  const l = make(); accept(l, 1, [0]); assert.equal(l.fail('source-invalid').status, 'lost');
  assert.equal(l.close().reason, 'source-invalid'); assert.equal(accept(l, 2, [1]).status, 'lost'); assert.equal(l.snapshot().aliveCount, 0);
});
test('explicit close is permanent and fail/close do not throw on unknown reasons', () => {
  const l = make(); assert.equal(l.close({}).status, 'closed'); assert.equal(l.fail(null).status, 'closed'); assert.equal(accept(l, 1, []).status, 'closed');
});
test('bounded memory keeps only alive IDs across4096 churn frames, without a retired set', () => {
  const l = make(); for (let n = 1; n <= 4096; n++) assert.equal(accept(l, n, [n * 2, n * 2 + 1]).status, 'accepted');
  const r = l.snapshot(); assert.equal(r.aliveCount, 2); assert.equal(r.mintHighWater, 8193); assert.equal(r.acceptedFrames, 4096);
  assert.equal('retiredIds' in r, false); assert.equal(r.acquisitionProvenance, 'unknown'); assert.equal(r.allocatorAttested, false);
});
test('lifecycle retirement during a proxy read cannot commit a frame afterward', () => {
  const l = make(); const p = new Proxy({ scopeKey: 'owner:model', sequence: 1, ids: [0] }, {
    ownKeys(target) { l.close('proxy-close'); return Reflect.ownKeys(target); },
  });
  assert.equal(l.accept(p).status, 'closed'); assert.equal(l.snapshot().acceptedFrames, 0);
});
test('reentrant accept during a proxy read is terminal and neither tail commits', () => {
  const l = make(); const p = new Proxy({ scopeKey: 'owner:model', sequence: 1, ids: [0] }, {
    ownKeys(target) { accept(l, 1, [100]); return Reflect.ownKeys(target); },
  });
  const r = l.accept(p); assert.equal(r.status, 'lost'); assert.equal(r.reason, 'reentrant-accept');
  assert.equal(r.acceptedFrames, 0); assert.equal(r.mintHighWater, -1);
});
