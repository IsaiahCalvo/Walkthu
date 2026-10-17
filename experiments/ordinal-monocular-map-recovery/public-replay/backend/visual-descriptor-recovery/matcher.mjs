// SPDX-License-Identifier: MIT
// Original bounded matcher. Descriptor candidates confer no geometric or position authority.
export const BINARY_MATCH_POLICY = Object.freeze({
  protocol: 'walkthu-binary-descriptor-candidates/v1',
  maximumRecordsPerSide: 80, descriptorBytes: 32,
  maximumHammingDistance: 64, ratioNumerator: 3, ratioDenominator: 4,
  ratioBoundary: 'strict', geometryQualified: false,
});
const EMPTY = Object.freeze([]);
function fields(value, expected, array = false) {
  if (value === null || typeof value !== 'object') throw Error('shape');
  const proto = Object.getPrototypeOf(value);
  if (array ? !Array.isArray(value) || proto !== Array.prototype :
      Array.isArray(value) || proto !== Object.prototype && proto !== null) throw Error('prototype');
  const result = Object.getOwnPropertyDescriptors(value);
  const keys = Reflect.ownKeys(result);
  if (keys.length !== expected.length || keys.some(key => typeof key !== 'string' || !expected.includes(key))) throw Error('fields');
  if (expected.some(key => !Object.hasOwn(result, key) || !Object.hasOwn(result[key], 'value'))) throw Error('accessor');
  return result;
}
function arrayValues(value, minimum, maximum) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw Error('array');
  const length = Object.getOwnPropertyDescriptor(value, 'length');
  if (!length || !Object.hasOwn(length, 'value') || !Number.isSafeInteger(length.value) ||
      length.value < minimum || length.value > maximum) throw Error('length');
  const names = ['length', ...Array.from({ length: length.value }, (_, i) => String(i))];
  const own = fields(value, names, true);
  if (own.length.value !== length.value) throw Error('changed-length');
  return names.slice(1).map(key => own[key].value);
}
function snapshot(value) {
  const ids = new Set();
  return arrayValues(value, 0, BINARY_MATCH_POLICY.maximumRecordsPerSide).map(entry => {
    const own = fields(entry, ['id', 'bytes']);
    const id = own.id.value;
    if (!Number.isSafeInteger(id) || id < 0 || ids.has(id)) throw Error('id');
    ids.add(id);
    const bytes = arrayValues(own.bytes.value, 32, 32);
    if (bytes.some(byte => !Number.isSafeInteger(byte) || byte < 0 || byte > 255)) throw Error('byte');
    return { id, bytes };
  }).sort((a, b) => a.id - b.id);
}
function hamming(a, b) {
  let distance = 0;
  for (let i = 0; i < 32; i++) {
    let bits = a[i] ^ b[i];
    while (bits) { bits &= bits - 1; distance++; }
  }
  return distance;
}
function nearest() { return { index: -1, first: 257, second: 257 }; }
function consider(best, distance, index) {
  if (distance < best.first) {
    best.second = best.first; best.first = distance; best.index = index;
  } else if (distance < best.second) best.second = distance;
}
function qualifies(best) {
  return best.index >= 0 && best.second <= 256 && best.second > 0 &&
    best.first < best.second && best.first <= BINARY_MATCH_POLICY.maximumHammingDistance &&
    best.first * BINARY_MATCH_POLICY.ratioDenominator < best.second * BINARY_MATCH_POLICY.ratioNumerator;
}
function result(state, reason, leftCount, rightCount, candidates = EMPTY) {
  return Object.freeze({ protocol: BINARY_MATCH_POLICY.protocol, state, reason,
    leftCount, rightCount, geometryQualified: false,
    candidates: candidates === EMPTY ? EMPTY : Object.freeze(candidates) });
}
/**
 * Inputs: ordinary arrays of <=80 { id: nonnegative safe integer, bytes: ordinary
 * array of exactly 32 integer bytes }. Only those own data fields are accepted.
 * Invalid input returns no candidates. Results contain copied scalar IDs/counts.
 * Tied/zero-second nearest distances abstain. Equality at ratio .75 abstains.
 * Distances<=64 pass the absolute gate. Neither gate is accuracy-qualified.
 * No caller-supplied policy, geometry, map, clocks, owner, pose or confidence.
 */
export function matchBinaryDescriptors(leftInput, rightInput) {
  let left, right;
  try { left = snapshot(leftInput); right = snapshot(rightInput); }
  catch { return result('invalid-input', 'invalid-descriptor-input', null, null); }
  if (left.length < 2 || right.length < 2) {
    return result('abstained', 'insufficient-neighbours', left.length, right.length);
  }
  const forward = left.map(nearest), backward = right.map(nearest);
  for (let i = 0; i < left.length; i++) for (let j = 0; j < right.length; j++) {
    const distance = hamming(left[i].bytes, right[j].bytes);
    consider(forward[i], distance, j); consider(backward[j], distance, i);
  }
  const candidates = [];
  for (let i = 0; i < left.length; i++) {
    const f = forward[i];
    if (!qualifies(f)) continue;
    const b = backward[f.index];
    if (!qualifies(b) || b.index !== i) continue;
    candidates.push(Object.freeze({ leftId: left[i].id, rightId: right[f.index].id,
      distance: f.first, secondLeftDistance: f.second, secondRightDistance: b.second }));
  }
  return result(candidates.length ? 'candidates' : 'abstained',
    candidates.length ? 'mutual-descriptor-candidates-only' : 'no-mutual-qualified-match',
    left.length, right.length, candidates);
}
