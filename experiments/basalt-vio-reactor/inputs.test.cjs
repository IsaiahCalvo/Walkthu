const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseLine, command } = require('./inputs.cjs');
test('source nanoseconds are exact strings before JSON number parsing', () => {
  const row = parseLine('{"type":"imu","t_ns":1600000000000000001,"accel":[0,0,1],"gyro":[0,0,0]}');
  assert.equal(row.t_ns, '1600000000000000001');
  assert.equal(command(row).source_ns, '1600000000000000001');
});
test('noncanonical, fractional, quoted, repeated and overflowing source clocks fail', () => {
  for (const value of ['1.5', '1e3', '-1', '01', '"1"', '9223372036854775808'])
    assert.throws(() => parseLine('{"type":"imu","t_ns":' + value + '}'));
  assert.throws(() => parseLine('{"type":"imu","t_ns":1,"t_ns":2}'));
  assert.throws(() => parseLine('{"type":"metadata","t_ns":1}'));
});
test('metadata and current observation payload are preserved without position promotion', () => {
  assert.equal(parseLine('{"type":"metadata","frame_epoch":"one"}').frame_epoch, 'one');
  const c = command(parseLine('{"type":"camera","t_ns":1,"capture_id":"one","observations":[[[7,1.25,2.5]]]}'));
  assert.equal(c.source_valid, true); assert.deepEqual(c.observations, [[[7, 1.25, 2.5]]]);
  assert.equal(c.metric_pose, undefined);
});
