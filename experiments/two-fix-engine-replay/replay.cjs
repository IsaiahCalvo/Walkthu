// SPDX-License-Identifier: MIT
// Actual engine integration; input contains poses and TWO explicit positions only.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { IndoorTrackingEngine } = require(process.argv[2]);
const page = (xPct, yPct, width = 1000, height = 1000) => ({ documentId: 'synthetic-plan', assetId: 'revision-1', pageIndex: 0, xPct, yPct, width, height });
function session() {
  let serial = 0;
  const engine = new IndoorTrackingEngine('authored-replay', { allowConditionalProviders: true, allowReceiptTimedProviderPoses: true });
  const envelope = at => ({ eventId: `replay-${++serial}`, receivedSessionMs: at, clock: { id: 'authored-replay-receipt', epoch: 'replay-1', value: at, unit: 'ms', semantics: 'receipt-only', mappedSessionMs: null, mappingErrorMs: null } });
  const send = (at, body) => { const decision = engine.accept({ ...envelope(at), ...body }); assert.equal(decision.accepted, true, decision.reason); return engine.snapshot(at); };
  const pose = (at, c, lost = false) => send(at, { kind: 'provider-pose', pose: { providerId: 'sealed-basalt', frameId: 'conditional-configured-Basalt-XY-Z', frameEpoch: c.frameEpoch, horizontalHandedness: 'right-handed-up', xM: c.xM, yM: c.yM, upM: c.upM, reportedErrorM: null, tracking: lost ? 'lost' : 'tracking', qualification: 'conditional', qualificationEvidenceId: 'explicit-unmeasured-camera-and-gravity-model', nativeBuildId: null, providerVersion: '659-' + c.worldEpoch + '-' + c.profileId, correlationGroups: ['Basalt-camera-IMU-shared-estimator'], physicalFloorId: null } });
  const fix = (at, p) => send(at, { kind: 'confirm-location', physicalFloorId: 'authored-single-level', page: p });
  return { engine, pose, fix };
}
function controls() {
  const c = { frameEpoch: 'frame-1', worldEpoch: 'world-1', profileId: 'profile-1', xM: 0, yM: 0, upM: 0 };
  const s = session(); s.pose(0, c); const before = s.fix(0, page(.2, .4, 1000, 500));
  assert.equal(before.pageEstimate, null); assert.equal(before.registrationProgress, 'needs-separated-fix');
  const immutable = JSON.stringify(before);
  s.pose(50, { ...c, xM: 1 }); s.fix(50, page(.3, .4, 1000, 500));
  const current = s.pose(100, { ...c, xM: 1, yM: 1 });
  assert.equal(current.state, 'estimated'); assert(Math.abs(current.pageEstimate.xPct - .3) < 1e-12); assert(Math.abs(current.pageEstimate.yPct - .2) < 1e-12);
  assert.equal(JSON.stringify(before), immutable);
  const lost = s.pose(150, { ...c, xM: 1, yM: 1 }, true); assert.equal(lost.pageEstimate, null);
  const t = session(); t.pose(0, c); t.fix(0, page(.2, .4)); t.pose(50, { ...c, xM: .1 }); t.fix(50, page(.3, .4)); assert.equal(t.engine.snapshot().pageEstimate, null);
  const u = session(); u.pose(0, c); u.fix(0, page(.2, .4)); u.pose(50, { ...c, xM: 1 }); u.fix(50, page(.3, .4)); const changed = u.pose(100, { ...c, frameEpoch: 'frame-2', xM: 2 }); assert.equal(changed.pageEstimate, null);
  return { passed: true, checks: ['one-fix-no-registration', 'known-nonsquare-reflection', 'no-future-rewrite', 'loss-removes-estimate', 'short-baseline-refused', 'frame-change-retires-registration'] };
}
if (process.argv[3] === '--controls') { console.log(JSON.stringify(controls())); process.exit(0); }
const input = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
assert.equal(input.queries, 601); assert.deepEqual(Object.keys(input.fixes), ['33', '200']);
const results = {};
for (const [method, rows] of Object.entries(input.methods)) {
  assert.equal(rows.length, 601);
  for (const offset of [0, .25, 1]) {
    const s = session(), records = []; let last = null;
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index]; assert.equal(row.index, index);
      if (row.candidate) { last = row.candidate; s.pose(row.at, last); }
      else if (last) s.pose(row.at, last, true);
      if (index === 33 || index === 200) { const p = input.fixes[index]; s.fix(row.at, page(p.xPct + (index === 200 ? offset / 100 : 0), p.yPct)); }
      const value = s.engine.snapshot(row.at);
      records.push({ index, state: value.state, reason: value.reason, progress: value.registrationProgress, page: value.pageEstimate ? { xPct: value.pageEstimate.xPct, yPct: value.pageEstimate.yPct, scale: Math.hypot(value.pageEstimate.registration.a, value.pageEstimate.registration.b) } : null, uncertainty: value.uncertainty });
    }
    results[method + ':' + offset] = records;
  }
}
fs.writeFileSync(process.argv[4], JSON.stringify(results));
