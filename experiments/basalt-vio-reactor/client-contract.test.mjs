// Authored ABI-boundary fixtures only; no mocked numerical backend is qualified.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IncrementalClient } from './client.mjs';

const scope = { source_clock: 'authored-ns', clock_epoch: 'source-one', frame_epoch: 'world-one' };
function fixture(change = value => value) {
  const memory = new WebAssembly.Memory({ initial: 2 });
  let text = '', length = 0, calls = 0, frees = 0;
  const exports = { memory, walkthu_alloc: () => 1024,
    walkthu_free: () => { frees++; return 0; }, walkthu_result_ptr: () => 65536,
    walkthu_result_len: () => length,
    walkthu_call(pointer, size) {
      calls++;
      const input = JSON.parse(new TextDecoder().decode(new Uint8Array(memory.buffer, pointer, size)));
      let value = { request_id: input.request_id, status: input.action === 'create' ? 'created' : 'accepted-imu',
        handle: 1, ...scope, native_qualified_position: false, metric_pose: null, walking_heading: null, physical_floor: null,
        ingested_imu_ns: input.source_ns ?? null, consumed_imu_ns: null };
      value = change(value, input);
      const bytes = new TextEncoder().encode(JSON.stringify(value)); length = bytes.length;
      new Uint8Array(memory.buffer, 65536, length).set(bytes); text = JSON.stringify(value);
      return value.status === 'waiting-imu' ? 1 : 0;
    } };
  const client = new IncrementalClient(exports);
  const create = () => client.call({ action: 'create', mode: 'mono', qualification: 'authored-simulation-only', ...scope });
  return { client, exports, create, calls: () => calls, frees: () => frees, text: () => text };
}
test('exact source ns survive ownership copying and no-source-clock promotion', () => {
  const f = fixture(); const value = f.create();
  assert.equal(value.native_qualified_position, false); assert.ok(Object.isFrozen(value));
  const result = f.client.command('imu', { source_ns: '1600000000000000001', accel: [0, 0, 1], gyro: [0, 0, 0] });
  assert.equal(result.ingested_imu_ns, '1600000000000000001'); assert.equal(result.consumed_imu_ns, null);
  assert.equal(f.frees(), 2);
});
test('unsafe numeric or fractional clocks fail before an ABI call and poison the session', () => {
  for (const source_ns of [1600000000000000001, '1.5', '01', '-1', '9223372036854775808']) {
    const f = fixture(); f.create();
    assert.throws(() => f.client.command('imu', { source_ns }), /exact-string/);
    assert.equal(f.calls(), 1);
    assert.throws(() => f.client.command('pump'), /poisoned-worker/);
  }
});
test('terminal WASM throw never calls even free on the poisoned module', () => {
  const f = fixture(); f.create();
  f.exports.walkthu_call = () => { throw Error('actual-host-exception-shape'); };
  assert.throws(() => f.client.command('pump'), /actual-host-exception/);
  assert.equal(f.frees(), 1);
  assert.throws(() => f.client.command('pump'), /poisoned-worker/);
});
test('stale request responses and changed source epochs cannot authorize state', () => {
  for (const edit of [v => ({ ...v, request_id: '99' }), v => ({ ...v, clock_epoch: 'wrong' })]) {
    const f = fixture(edit);
    assert.throws(f.create, /stale-or-unknown|source-scope-change/);
    assert.ok(f.client.failed);
  }
});
test('a metadata-only ABI cannot promote position or omit consumption provenance', () => {
  for (const edit of [v => ({ ...v, native_qualified_position: true }), v => ({ ...v, metric_pose: [1, 2] }),
    v => { delete v.consumed_imu_ns; return v; }, v => ({ ...v, consumed_imu_ns: '3', ingested_imu_ns: '2' })]) {
    const f = fixture(edit); assert.throws(f.create); assert.ok(f.client.failed);
  }
});
test('oversized output and unsafe pointers poison before decoding', () => {
  const f = fixture(); f.exports.walkthu_result_len = () => 1048577;
  assert.throws(f.create, /output-pointer-range/); assert.equal(f.frees(), 0);
  const other = fixture(); other.exports.walkthu_alloc = () => -1;
  assert.throws(other.create, /input-pointer-range/); assert.equal(other.frees(), 0);
});

function emissionFixture(edit = row => row) {
  const f = fixture((value, input) => {
    if (input.action === 'camera') return { ...value, status: 'accepted-camera', ingested_imu_ns: '110', consumed_imu_ns: '110' };
    if (input.action !== 'pump') return value;
    return { ...value, status: 'emitted', ingested_imu_ns: '110', consumed_imu_ns: '110',
      diagnostic_output: edit({ ...scope, target_ns: '100', consumed_imu_ns: '110',
        emission_steady_ns: '200', receipt_steady_ns: '201', maximum_consumed_imu_gap_ns: '10', revision: 0,
        finite: true, synthetic_support_eligible: true, source_valid: true, support_lost: false,
        support_count: 30, persistent_ids: 30, pixel_bbox_area_ratio: .1,
        native_qualified_position: false, sensor_to_host_mapping: null, native_build: null,
        physical_up_qualification: null, graph_health: null, optimizer_health: null,
        position: [0, 0, 0], quaternion_wxyz: [1, 0, 0, 0] }) };
  });
  f.create(); f.client.command('camera', { source_ns: '100' }); return f;
}
test('complete diagnostic emission preserves exact clocks and remains unqualified', () => {
  const f = emissionFixture(); const value = f.client.command('pump');
  assert.equal(value.diagnostic_output.target_ns, '100'); assert.equal(value.metric_pose, null);
});
test('missing, retrograde and revised emission provenance poisons the client', () => {
  for (const key of ['target_ns', 'consumed_imu_ns', 'emission_steady_ns', 'receipt_steady_ns', 'maximum_consumed_imu_gap_ns']) {
    const f = emissionFixture(row => { delete row[key]; return row; });
    assert.throws(() => f.client.command('pump')); assert.ok(f.client.failed);
  }
  for (const patch of [{ revision: 1 }, { finite: 'true' }, { synthetic_support_eligible: 1 },
    { consumed_imu_ns: '99' }, { receipt_steady_ns: '199' }, { consumed_imu_ns: '111' }]) {
    const f = emissionFixture(row => ({ ...row, ...patch }));
    assert.throws(() => f.client.command('pump')); assert.ok(f.client.failed);
  }
});
test('synthetic eligibility requires declared support and bounded timing', () => {
  for (const patch of [{ source_valid: false }, { support_lost: true }, { support_count: 29 },
    { persistent_ids: 29 }, { pixel_bbox_area_ratio: .01 }, { maximum_consumed_imu_gap_ns: '20000001' }]) {
    const f = emissionFixture(row => ({ ...row, ...patch })); assert.throws(() => f.client.command('pump'));
  }
});
test('explicitly failed diagnostic clocks remain visible without eligibility', () => {
  const f = emissionFixture(row => ({ ...row, synthetic_support_eligible: false,
    maximum_consumed_imu_gap_ns: '20000001', support_lost: true }));
  assert.equal(f.client.command('pump').diagnostic_output.synthetic_support_eligible, false);
});
