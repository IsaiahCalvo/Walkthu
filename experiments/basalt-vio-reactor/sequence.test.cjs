// Authored transport fixture only, not an estimator replacement.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sequence } = require('./sequence.cjs');
test('transport waits for each ACK and withholds later sensor events', async () => {
  let active = false, pending = null, done = null, imu = null;
  const seen = [], outputs = [];
  const send = async input => {
    assert.equal(active, false); active = true;
    await new Promise(resolve => setImmediate(resolve)); seen.push(input.action);
    let status;
    if (input.action === 'create') { assert.equal(input.mode, 'stereo'); status = 'created'; }
    else if (input.action === 'camera') {
      if (done === input.source_ns) status = 'duplicate';
      else if (pending) status = 'duplicate-pending';
      else { pending = input.source_ns; status = 'accepted-camera'; }
    } else if (input.action === 'imu') { imu = input.source_ns; status = 'accepted-imu'; }
    else if (input.action === 'pump') {
      if (done && !pending) status = 'waiting-camera';
      else if (BigInt(imu ?? 0) <= BigInt(pending)) status = 'waiting-imu';
      else { done = pending; pending = null; status = 'emitted'; }
    } else status = input.action === 'finish' ? 'finished' : 'destroyed';
    // Closed probe follows finish; no synthetic numerical state is supplied.
    if (input.action === 'pump' && seen.at(-2) === 'finish') status = 'closed';
    active = false;
    return { status, handle: 1, ...(status === 'emitted' ? { diagnostic_output: { target_ns: done } } : {}) };
  };
  const result = await sequence({ mode: 'empty', qualification: 'authored-simulation-only', source_clock: 'one', clock_epoch: 'one', frame_epoch: 'one' },
    [{ type: 'camera', t_ns: '100', capture_id: 'one', observations: [[]] }, { type: 'imu', t_ns: '101', accel: [0,0,1], gyro: [0,0,0] }], send,
    async value => { await new Promise(resolve => setImmediate(resolve)); outputs.push(value); });
  assert.equal(result.emitted_states, 1); assert.equal(result.waiting_imu_responses, 1); assert.equal(result.duplicate_responses, 2);
  assert.equal(outputs.length, 1);
  assert.deepEqual(seen.slice(0, 6), ['create', 'camera', 'camera', 'pump', 'imu', 'pump']);
});
