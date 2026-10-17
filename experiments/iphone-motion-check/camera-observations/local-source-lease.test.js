'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLocalSourceLease } = require('./local-source-lease');

test('construction handoff precedes first read and disposal withdraws first', () => {
  const order = [], pipeline = { localFeatureSource: Object.freeze({ epoch: 'authored' }) };
  const lease = createLocalSourceLease({ pipeline,
    onSource(source) { assert.equal(source, pipeline); order.push('attach'); return () => order.push('withdraw'); },
    onFeatures(read) { order.push(read); } });
  lease.deliver('read'); lease.close(); order.push('dispose'); lease.deliver('stale'); lease.close();
  assert.deepEqual(order, ['attach', 'read', 'withdraw', 'dispose']);
});
test('old callbacks and cleanup cannot act on a replacement lease', () => {
  const old = [], current = [];
  const first = createLocalSourceLease({ pipeline: {}, onSource: () => () => old.push('closed'), onFeatures: value => { old.push(value); } });
  first.close();
  const second = createLocalSourceLease({ pipeline: {}, onSource: () => () => current.push('closed'), onFeatures: value => { current.push(value); } });
  first.deliver('stale'); first.close(); second.deliver('fresh');
  assert.deepEqual(old, ['closed']); assert.deepEqual(current, ['fresh']); second.close();
});
test('consumer exceptions withdraw without escaping into the camera recorder', () => {
  let closed = 0, reads = 0;
  const lease = createLocalSourceLease({ pipeline: {}, onSource: () => () => { closed++; throw Error('cleanup'); },
    onFeatures() { reads++; throw Error('consumer'); } });
  assert.doesNotThrow(() => lease.deliver({})); lease.deliver({}); lease.close();
  assert.equal(reads, 1); assert.equal(closed, 1);
});
test('failed source attachment prevents delivery', () => {
  let reads = 0;
  const lease = createLocalSourceLease({ pipeline: {}, onSource() { throw Error('source'); }, onFeatures() { reads++; } });
  lease.deliver({}); assert.equal(reads, 0);
});
test('asynchronous attachment is refused and rejection is consumed', async () => {
  let reads = 0;
  const lease = createLocalSourceLease({ pipeline: {}, onSource: () => Promise.reject(Error('async')), onFeatures() { reads++; } });
  await Promise.resolve(); lease.deliver({}); assert.equal(reads, 0);
});
test('asynchronous delivery withdraws before another read', async () => {
  let reads = 0, closed = 0;
  const lease = createLocalSourceLease({ pipeline: {}, onSource: () => () => { closed++; },
    onFeatures() { reads++; return Promise.reject(Error('async')); } });
  lease.deliver({}); lease.deliver({}); await Promise.resolve();
  assert.equal(reads, 1); assert.equal(closed, 1);
});
test('reentrant delivery retires exactly this lease', () => {
  let reads = 0, closed = 0, lease;
  lease = createLocalSourceLease({ pipeline: {}, onSource: () => () => { closed++; },
    onFeatures() { reads++; lease.deliver({}); } });
  lease.deliver({}); lease.deliver({}); assert.equal(reads, 1); assert.equal(closed, 1);
});
test('existing feature-only callback remains supported without source listener', () => {
  const values = [], lease = createLocalSourceLease({ pipeline: {}, onFeatures(value) { values.push(value); } });
  lease.deliver(1); lease.close(); lease.deliver(2); assert.deepEqual(values, [1]);
});
test('rejected async cleanup is consumed and close stays idempotent', async () => {
  let closed = 0;
  const lease = createLocalSourceLease({ pipeline: {}, onSource: () => () => { closed++; return Promise.reject(Error('cleanup')); } });
  lease.close(); lease.close(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(closed, 1);
});
