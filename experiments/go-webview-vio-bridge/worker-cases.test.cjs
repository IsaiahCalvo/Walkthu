// Authored UNRUN source-amendment controls; no Worker/images/WASM/browser.
const test = require('node:test'), assert = require('node:assert/strict');
const { createHeartbeat, violatesHeartbeat, runIndependentCases } = require('./worker-cases.cjs');
test('first interval, phase tags and maximum survive later short intervals without reset', () => {
  const h = createHeartbeat(10);
  assert.deepEqual(h.sample(410, 'init'), { startNowMs: 10, previousNowMs: 10, gapMs: 400, maximumGapMs: 400, samples: 1, fromPhase: 'setup', toPhase: 'init' });
  const next = h.sample(510, 'fixture'); assert.equal(next.maximumGapMs, 400); assert.equal(next.fromPhase, 'init');
  assert.equal(h.snapshot().startNowMs, 10); assert.equal(h.snapshot().samples, 2); assert.equal(next.toPhase, 'fixture');
  assert.equal(violatesHeartbeat({ samples: 1, maximumGapMs: 400 }), false);
  assert.equal(violatesHeartbeat(h.snapshot()), true);
  assert.equal(violatesHeartbeat({ samples: 2, maximumGapMs: 250 }), false);
  assert.throws(() => h.sample(509, 'ready'), /clock/); assert.throws(() => h.sample(511, 'invented'), /phase/);
});
const fixture = ({ badCleanup = false, badGuard = false, unknown = false } = {}) => {
  const called = [], records = {};
  return { called, records, options: { names: ['nominal', 'empty', 'frozen'],
    run: async name => { called.push(name); if (unknown && name === 'nominal') throw Error('realm-crash'); return { status: name === 'nominal' ? 'failed' : 'passed', cleanupWitness: true }; },
    cleanup: async (_name, value) => { if (badCleanup || !value.cleanupWitness) throw Error('cleanup-unproven'); },
    guard: async () => { if (badGuard) throw Error('source-changed'); },
    record: (name, value) => { records[name] = { ...records[name], ...value }; } } };
};
test('failed nominal continues to both negative controls after verified cleanup; overall remains failed', async () => {
  const f = fixture(); assert.equal(await runIndependentCases(f.options), false);
  assert.deepEqual(f.called, ['nominal', 'empty', 'frozen']); assert.equal(f.records.nominal.status, 'failed');
  assert.equal(f.records.empty.caseCleanup, 'passed'); assert.equal(f.records.frozen.postCaseGuards, 'passed');
});
test('unknown realm outcome or failed strict cleanup blocks later cases', async () => {
  for (const args of [{ unknown: true }, { badCleanup: true }]) {
    const f = fixture(args); await assert.rejects(runIndependentCases(f.options), /cleanup/);
    assert.deepEqual(f.called, ['nominal']); assert.equal(f.records.nominal.continuationBlocked, true);
  }
});
test('post-case input change blocks later cases even after successful cleanup', async () => {
  const f = fixture({ badGuard: true }); await assert.rejects(runIndependentCases(f.options), /source-changed/);
  assert.deepEqual(f.called, ['nominal']); assert.equal(f.records.nominal.caseCleanup, 'passed');
});
test('heartbeat trace admits only exact numeric timing/phase metadata and owns a frozen copy', () => {
  const { createLedger } = require('./worker-trace.cjs');
  const h = createHeartbeat(1).sample(301, 'init');
  const base = { case: 'nominal', stage: 'ui-heartbeat', transaction: null, rpc: null, action: null, status: null,
    realm: 'page', nowMs: 301, timeOrigin: 1000, heartbeat: { ...h } };
  const saved = createLedger().accept(base); base.heartbeat.gapMs = 99;
  assert.equal(saved.heartbeat.gapMs, 300); assert.equal(Object.isFrozen(saved.heartbeat), true);
  for (const heartbeat of [{ ...h, pixels: 'AA==' }, { ...h, gapMs: 299 }, { ...h, samples: .5 }, { ...h, maximumGapMs: 1 }]) {
    assert.throws(() => createLedger().accept({ ...base, heartbeat }), /heartbeat/);
  }
});
