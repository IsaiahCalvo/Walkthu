// MIT. Authored protocol controls; importing driver does not start producer/host.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calibration, logical, CELLS } from './case.mjs';

test('provided DS nominal continuous-grid approximation preserves lens tail and extrinsics', () => {
  const original = { value0: { resolution: [[512, 512]], intrinsics: [{ camera_type: 'ds', intrinsics: { fx: 400, fy: 410, cx: 250, cy: 251, xi: .4, alpha: .6 } }],
    T_imu_cam: [{ px: .1, py: .2, pz: .3, qx: 0, qy: 0, qz: 0, qw: 1 }], calib_accel_bias: Array(9).fill(.2), calib_gyro_bias: Array(12).fill(.3) } };
  const prior = structuredClone(original);
  for (const side of [120,240]) {
  const result = calibration(original, side), k = result.value0.intrinsics[0].intrinsics;
  assert.deepEqual(original, prior); assert.deepEqual(result.value0.T_imu_cam, original.value0.T_imu_cam);
  assert.equal(k.fx, 400*side/512); assert.equal(k.fy, 410*side/512);
  assert.equal(k.cx, (250+.5)*side/512-.5); assert.equal(k.cy, (251+.5)*side/512-.5);
  assert.equal(k.xi, .4); assert.equal(k.alpha, .6);
  assert.deepEqual(result.value0.resolution,[[side,side]]);
  assert.ok(result.value0.calib_accel_bias.every(v => v === 0)); assert.ok(result.value0.calib_gyro_bias.every(v => v === 0));
  }
  assert.throws(()=>calibration(original,160));
});

test('causal equality omits only named host timing, retaining source clocks/zero IDs/pose/graph', () => {
  const raw = { input: { source_ns: '1500000000000000001' }, output: { consumed_imu_ns: '1500000000000000002', emission_steady_ns: '5', receipt_steady_ns: '6',
    position: [1, 2, 3], source_support_observer: { target_ns: '1500000000000000001', graph_before: { observation_keys: [{ internal_lmdb_id: 0 }] } } },
    provider: { candidate: { emissionSteadyNs: '5', receiptSteadyNs: '6', xM: 1 } } };
  const projected = logical(raw);
  assert.equal(projected.input.source_ns, raw.input.source_ns); assert.equal(projected.output.consumed_imu_ns, raw.output.consumed_imu_ns);
  assert.deepEqual(projected.output.position, [1, 2, 3]); assert.equal(projected.output.source_support_observer.graph_before.observation_keys[0].internal_lmdb_id, 0);
  assert.equal(projected.provider.candidate.xM, 1); assert.equal(Object.hasOwn(projected.provider.candidate, 'emissionSteadyNs'), false);
  assert.equal(raw.output.emission_steady_ns, '5');
});

test('source clock, consumed watermark, graph revision and pose differences remain failures', () => {
  const row = { output: { target_ns: '1', consumed_imu_ns: '2', position: [1, 2, 3], revision: 0, source_support_observer: { source_emission_revision: 0 } } };
  for (const edit of [r => { r.output.target_ns = '2'; }, r => { r.output.consumed_imu_ns = '3'; }, r => { r.output.position[0] = 4; }, r => { r.output.source_support_observer.source_emission_revision = 1; }]) {
    const other = structuredClone(row); edit(other); assert.notDeepEqual(logical(other), logical(row));
  }
});

test('only the predeclared resolution/budget factorial is executable',()=>{
 assert.deepEqual(Object.keys(CELLS),['current120x8','current120x16','prospective240x8','prospective240x16']);
 assert.deepEqual(Object.values(CELLS).map(v=>[v.side,v.attempts]),[[120,8],[120,16],[240,8],[240,16]]);
});
