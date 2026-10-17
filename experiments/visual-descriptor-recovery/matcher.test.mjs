// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { BINARY_MATCH_POLICY, matchBinaryDescriptors as match } from './matcher.mjs';
const bytes = bits => Array.from({ length: 32 }, (_, i) => {
  const remaining = Math.max(0, Math.min(8, bits - i * 8));
  return (1 << remaining) - 1;
});
const entry = (id, bits) => ({ id, bytes: bytes(bits) });
const normal = () => [[entry(10, 0), entry(20, 256)], [entry(40, 256), entry(30, 0)]];
const ids = result => result.candidates.map(({ leftId, rightId }) => [leftId, rightId]);
const invalid = (left, right = normal()[1]) => {
  const result = match(left, right);
  assert.equal(result.state, 'invalid-input');
  assert.deepEqual(result.candidates, []);
  assert.equal(result.leftCount, null);
  assert.equal(result.rightCount, null);
};

test('exact mutually unique descriptors produce sorted candidate IDs only', () => {
  const result = match(...normal());
  assert.deepEqual(ids(result), [[10, 30], [20, 40]]);
  assert.equal(result.geometryQualified, false);
  assert.deepEqual(Object.keys(result), ['protocol', 'state', 'reason', 'leftCount', 'rightCount', 'geometryQualified', 'candidates']);
  assert.deepEqual(result.candidates[0], { leftId: 10, rightId: 30, distance: 0, secondLeftDistance: 256, secondRightDistance: 256 });
});
test('absolute 64 boundary passes; 65 abstains despite passing ratio', () => {
  assert.deepEqual(ids(match([entry(1, 0), entry(2, 256)], [entry(3, 64), entry(4, 256)])), [[1, 3], [2, 4]]);
  assert.deepEqual(ids(match([entry(1, 0), entry(2, 256)], [entry(3, 65), entry(4, 256)])), [[2, 4]]);
});
test('ratio equality .75 abstains; strictly lower ratio passes', () => {
  const left = [entry(1, 0), entry(2, 256)];
  assert.equal(match(left, [entry(3, 48), entry(4, 64)]).candidates.some(x => x.leftId === 1), false);
  assert.equal(match(left, [entry(3, 47), entry(4, 64)]).candidates.some(x => x.leftId === 1 && x.rightId === 3), true);
});
test('one-neighbour and empty inputs abstain even for an exact match', () => {
  for (const [left, right] of [[[], []], [[entry(1, 0)], [entry(2, 0)]], [normal()[0], [entry(2, 0)]]]) {
    const result = match(left, right);
    assert.equal(result.state, 'abstained');
    assert.equal(result.reason, 'insufficient-neighbours');
    assert.deepEqual(result.candidates, []);
  }
});
test('duplicate descriptors and zero second distance cannot fail open through 0/0', () => {
  const result = match([entry(1, 0), entry(2, 0)], [entry(3, 0), entry(4, 0)]);
  assert.equal(result.state, 'abstained');
  assert.deepEqual(result.candidates, []);
});
test('a nonzero tied best distance also abstains', () => {
  const second = entry(4, 0); second.bytes[0] = 2;
  assert.equal(match([entry(1, 0), entry(2, 256)], [entry(3, 1), second]).candidates.some(x => x.leftId === 1), false);
});
test('mutual check prevents two queries claiming one descriptor', () => {
  const result = match([entry(1, 0), entry(2, 1)], [entry(3, 0), entry(4, 256)]);
  assert.deepEqual(ids(result), [[1, 3]]);
});
test('reverse ratio ambiguity rejects an otherwise qualified forward match', () => {
  const result = match([entry(1, 0), entry(2, 11)], [entry(3, 5), entry(4, 256)]);
  assert.equal(result.candidates.some(x => x.leftId === 1), false);
});
test('duplicate descriptors do not suppress unrelated unambiguous candidates', () => {
  const result = match([entry(1, 0), entry(2, 0), entry(3, 256)],
    [entry(4, 0), entry(5, 0), entry(6, 256)]);
  assert.deepEqual(ids(result), [[3, 6]]);
});
test('input permutations have byte-identical output ordering and diagnostics', () => {
  const [left, right] = normal();
  const expected = JSON.stringify(match(left, right));
  for (const a of [left, [...left].reverse()]) for (const b of [right, [...right].reverse()]) {
    assert.equal(JSON.stringify(match(a, b)), expected);
  }
});
test('accepted IDs include 0 and MAX_SAFE_INTEGER without numeric coercion', () => {
  assert.deepEqual(ids(match([entry(0, 0), entry(Number.MAX_SAFE_INTEGER, 256)], [entry(7, 0), entry(8, 256)])),
    [[0, 7], [Number.MAX_SAFE_INTEGER, 8]]);
});
test('source mutations cannot modify the frozen scalar-only output or policy', () => {
  const [left, right] = normal(), result = match(left, right);
  left[0].id = 99; left[0].bytes.fill(255); right.reverse();
  assert.deepEqual(ids(result), [[10, 30], [20, 40]]);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.candidates), true);
  assert.equal(Object.isFrozen(result.candidates[0]), true);
  assert.equal(Object.isFrozen(BINARY_MATCH_POLICY), true);
  assert.throws(() => { BINARY_MATCH_POLICY.maximumHammingDistance = 256; }, TypeError);
});
test('both sides reject duplicate/unsafe/coerced IDs', () => {
  for (const id of [-1, .5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1', null, true]) {
    invalid([entry(id, 0), entry(2, 256)]);
    invalid(normal()[0], [entry(id, 0), entry(2, 256)]);
  }
  invalid([entry(1, 0), entry(1, 256)]);
  invalid(normal()[0], [entry(1, 0), entry(1, 256)]);
});
test('descriptor bytes require exactly 32 ordinary integer bytes', () => {
  for (const bad of [-1, 256, .5, NaN, Infinity, '0', null, false]) {
    const value = entry(1, 0); value.bytes[0] = bad; invalid([value, entry(2, 256)]);
  }
  for (const value of [Array(31).fill(0), Array(33).fill(0), new Uint8Array(32), Array(32)]) {
    invalid([{ id: 1, bytes: value }, entry(2, 256)]);
  }
});
test('records/arrays reject extra fields, symbols, holes and custom prototypes', () => {
  for (const mutate of [
    value => { value[0].extra = 1; },
    value => { value[0][Symbol('extra')] = 1; },
    value => { value.extra = 1; },
    value => { value[Symbol('extra')] = 1; },
    value => { value[0].bytes.extra = 1; },
    value => { value[0].bytes[Symbol('extra')] = 1; },
    value => { delete value[0]; },
    value => { Object.setPrototypeOf(value, {}); },
    value => { Object.setPrototypeOf(value[0], {}); },
    value => { Object.setPrototypeOf(value[0].bytes, {}); },
  ]) { const value = normal()[0]; mutate(value); invalid(value); }
  invalid(null); invalid({}); invalid(new Uint8Array(2));
});
test('accessor fields are rejected without invoking getters', () => {
  let calls = 0;
  for (const where of ['id', 'bytes', 'outer', 'byte']) {
    const left = normal()[0];
    const target = where === 'outer' ? left : where === 'byte' ? left[0].bytes : left[0];
    const key = where === 'outer' || where === 'byte' ? '0' : where;
    Object.defineProperty(target, key, { get() { calls++; throw Error('must-not-run'); }, configurable: true });
    invalid(left);
  }
  assert.equal(calls, 0);
});
test('throwing reflection traps return invalid input without partial candidates', () => {
  invalid([new Proxy(entry(1, 0), { ownKeys() { throw Error('trap'); } }), entry(2, 256)]);
});
test('exact 80-record bound executes all matches; 81 refuses', () => {
  const left = Array.from({ length: 80 }, (_, id) => ({ id, bytes: [id, ...Array(31).fill(0)] }));
  const right = left.map(x => ({ id: x.id + 100, bytes: [...x.bytes] })).reverse();
  const result = match(left, right);
  assert.equal(result.candidates.length, 80);
  assert.equal(new Set(result.candidates.map(x => x.rightId)).size, 80);
  invalid([...left, entry(80, 256)], right);
  invalid(left, [...right, entry(180, 256)]);
});
test('frozen ordinary and null-prototype data records remain accepted', () => {
  const [left, right] = normal();
  for (const x of left) { Object.setPrototypeOf(x, null); Object.freeze(x.bytes); Object.freeze(x); }
  Object.freeze(left);
  assert.deepEqual(ids(match(left, right)), [[10, 30], [20, 40]]);
});
