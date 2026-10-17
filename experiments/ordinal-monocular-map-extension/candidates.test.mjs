import assert from 'node:assert/strict';
import test from 'node:test';
import { triangulatePendingLandmarks as triangulate } from './candidates.mjs';

const model = { width: 160, height: 120, K: [100,0,80,0,100,60,0,0,1] };
const I = [1,0,0,0,1,0,0,0,1];
const past = { R: I, t: [0,0,0] }, current = { R: I, t: [-1,0,0] };
const pair = { id: 0, past: [80,60], current: [60,60] };
const near = (a, b) => assert.ok(Math.abs(a-b) < 1e-9, `${a} != ${b}`);

test('triangulates analytic depth without giving a point pose authority', () => {
  const result = triangulate([pair], model, past, current);
  assert.equal(result.inputPairs, 1); assert.equal(result.candidates.length, 1);
  result.candidates[0].positionInMapGauge.forEach((x, i) => near(x, [0,0,5][i]));
  assert.equal(result.usableForPose, false);
  assert.equal(result.candidates[0].usableForPose, false);
  assert.equal(result.candidates[0].state, 'pending-independent-future-view');
  assert.equal(result.sourceQualified, false); assert.equal(result.calibrationQualified, false);
  assert.equal(result.physicalUp, null); assert.equal(result.walkingHeadingRad, null);
});
test('rotated known camera preserves the common map frame', () => {
  const rotated = { R: [0,-1,0,1,0,0,0,0,1], t: [0,-1,0] };
  const result = triangulate([{ ...pair, current: [80,40] }], model, past, rotated);
  assert.equal(result.candidates.length, 1);
  result.candidates[0].positionInMapGauge.forEach((x, i) => near(x, [0,0,5][i]));
});
test('uniform gauge change preserves pixels and scales geometry only', () => {
  const result = triangulate([pair], model, past, { R: I, t: [-3,0,0] });
  result.candidates[0].positionInMapGauge.forEach((x, i) => near(x, [0,0,15][i]));
  assert.equal(result.units, 'existing-map-gauge-not-metres');
});
test('same camera center cannot create depth, including pure rotation', () => {
  for (const pose of [past, { R: [0,-1,0,1,0,0,0,0,1], t: [0,0,0] }]) {
    const result = triangulate([pair], model, past, pose);
    assert.equal(result.candidates.length, 0);
    assert.deepEqual(result.rejected, { 'insufficient-baseline': 1 });
  }
});
test('far almost-parallel rays abstain rather than inventing finite depth', () => {
  const result = triangulate([{ ...pair, current: [79.9,60] }], model, past, current);
  assert.equal(result.candidates.length, 0);
  assert.deepEqual(result.rejected, { 'insufficient-forward-parallax': 1 });
});
test('behind-camera intersection and inconsistent vertical match are rejected', () => {
  const result = triangulate([
    { ...pair, id: 1, current: [100,60] }, { ...pair, id: 2, past: [81,61], current: [61,81] },
  ], model, past, current);
  assert.equal(result.candidates.length, 0);
  assert.equal(result.rejected['behind-camera'], 1);
  assert.equal(result.rejected.reprojection, 1);
});
test('every mixed-cohort observation remains in the denominator', () => {
  const result = triangulate([pair, { ...pair, id: 1, past: [81,61], current: [80.9,61] },
    { ...pair, id: 2, past: [82,62], current: [102,62] }], model, past, current);
  assert.equal(result.inputPairs, 3); assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates.length + Object.values(result.rejected).reduce((a,b) => a+b, 0), 3);
});
test('malformed data fails the entire call', () => {
  for (const values of [[pair, pair], [{ ...pair, current: [NaN,60] }], [{ ...pair, past: [-1,60] }],
    [{ ...pair, verified: true }], Array.from({ length: 81 }, (_, id) => ({ ...pair, id }))]) {
    assert.throws(() => triangulate(values, model, past, current));
  }
  const getter = { get id() { throw Error('getter must never run'); }, past: [80,60], current: [60,60] };
  assert.throws(() => triangulate([getter], model, past, current), /exact-data-fields/);
});
test('nonfinite, reflected and nonorthogonal poses fail before geometry', () => {
  for (const pose of [{ R: I, t: [NaN,0,0] }, { R: [-1,0,0,0,1,0,0,0,1], t: [0,0,0] },
    { R: [2,0,0,0,1,0,0,0,1], t: [0,0,0] }]) {
    assert.throws(() => triangulate([pair], model, past, pose));
  }
});
test('outputs own their arrays and freeze data without modifying caller values', () => {
  const input = structuredClone(pair), before = structuredClone(input);
  const result = triangulate([input], model, past, current);
  assert.deepEqual(input, before); assert.equal(Object.isFrozen(input), false);
  input.past[0] = 90;
  assert.deepEqual(result.candidates[0].observations.past, [80,60]);
  assert.throws(() => { result.candidates[0].positionInMapGauge[0] = 10; }, TypeError);
});
test('a translated out-of-plane gauge transform preserves two nonidentity cameras', () => {
  const R = [1,0,0,0,0,1,0,-1,0];
  const result = triangulate([pair], model, { R, t: [-2,-4,3] }, { R, t: [-3,-4,3] });
  assert.equal(result.candidates.length, 1);
  result.candidates[0].positionInMapGauge.forEach((x, i) => near(x, [2,-2,4][i]));
});
test('empty and exact80 cohorts keep complete denominators', () => {
  assert.equal(triangulate([], model, past, current).inputPairs, 0);
  const values = Array.from({ length: 80 }, (_, id) => {
    const [x,y,z] = [(id%10)*.1-.5, Math.floor(id/10)*.1-.4, 5+(id%3)*.2];
    return { id, past: [100*x/z+80,100*y/z+60], current: [100*(x-1)/z+80,100*y/z+60] };
  });
  const result = triangulate(values, model, past, current);
  assert.equal(result.inputPairs, 80); assert.equal(result.candidates.length, 80);
  assert.deepEqual(result.rejected, {});
});
test('nonfinite bearing arithmetic fails the call without a geometric verdict', () => {
  assert.throws(() => triangulate([{ ...pair, past: [81,60] }],
    { ...model, K: [Number.MIN_VALUE,0,80,0,100,60,0,0,1] }, past, current), /nonfinite-bearing-arithmetic/);
});
test('distinct IDs cannot duplicate either view pixel as independent evidence', () => {
  for (const second of [{ ...pair, id: 1, current: [61,61] }, { ...pair, id: 1, past: [81,61] }]) {
    assert.throws(() => triangulate([pair, second], model, past, current), /duplicate-candidate-pixel/);
  }
});
