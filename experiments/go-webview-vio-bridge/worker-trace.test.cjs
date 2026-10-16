// Authored UNRUN controls, no images/runtime.
const test = require('node:test'), assert = require('node:assert/strict');
const { createLedger, createBarrier } = require('./worker-trace.cjs');
const event = () => ({ case: 'nominal', stage: 'case-start', transaction: null, rpc: null, action: null,
  status: null, realm: 'page', nowMs: 1.5, timeOrigin: 1000 });
test('owned metadata snapshot and count', () => {
  const l = createLedger(), v = event(); const saved = l.accept(v); v.nowMs = 99;
  assert.equal(saved.nowMs, 1.5); assert.equal(l.snapshot().counts['nominal:case-start'], 1);
});
test('pixel/pose/coordinate extras and nonfinite/fractional IDs rejected', () => {
  for (const patch of [{ pixels: 'AA==' }, { pose: [0, 0, 0] }, { nowMs: NaN }, { transaction: .5 }]) {
    assert.throws(() => createLedger().accept({ ...event(), ...patch }));
  }
});
test('all512 slots retained and513th fails', () => {
  const l = createLedger(); for (let i = 0; i < 512; i++) l.accept(event());
  assert.throws(() => l.accept(event()), /cap/); assert.equal(l.snapshot().events, 512);
});

test('late asynchronous trace rejection blocks final success', async () => {
  let reject; const b = createBarrier(() => new Promise((_r, j) => { reject = j; }));
  void b.submit(event()); const draining = b.sealAndDrain(); reject(Error('late-disk-failure'));
  await assert.rejects(draining, /late-disk-failure/); assert.equal(b.snapshot().pending, 0);
});
test('flush waits every owned write before success', async () => {
  const release = []; const b = createBarrier(() => new Promise(r => release.push(r)));
  void b.submit(event()); void b.submit(event()); let drained = false;
  const task = b.sealAndDrain().then(value => { drained = true; return value; });
  release[0](); await Promise.resolve(); assert.equal(drained, false);
  release[1](); const state = await task; assert.equal(state.pending, 0); assert.equal(state.submitted, 2);
});
test('post-footer submission is remembered even when caller ignores rejection', async () => {
  const b = createBarrier(() => undefined); await b.sealAndDrain();
  void b.submit(event()); await Promise.resolve(); assert.match(b.snapshot().failure, /after-seal/);
  await assert.rejects(b.sealAndDrain(), /after-seal/);
});
