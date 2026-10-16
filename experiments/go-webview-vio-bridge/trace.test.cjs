// Authored UNRUN controls, no images/runtime.
const test = require('node:test'), assert = require('node:assert/strict');
const { createLedger } = require('./trace.cjs');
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
