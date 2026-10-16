// Original MIT. Source-only amendment; no pixel, pose or sensor payload storage.
(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GoWorkerCases = factory();
})(globalThis, function() {
'use strict';
const PHASES = Object.freeze(['setup', 'init', 'ready', 'fixture', 'processing', 'research-drain', 'source-ack', 'cleanup']);
function createHeartbeat(startNowMs) {
  if (!Number.isFinite(startNowMs) || startNowMs < 0) throw Error('heartbeat-clock');
  let previousNowMs = startNowMs, previousPhase = 'setup', maximumGapMs = null, samples = 0;
  return Object.freeze({
    sample(nowMs, phase) {
      if (!Number.isFinite(nowMs) || nowMs < previousNowMs || !PHASES.includes(phase) || samples >= 1200) throw Error('heartbeat-clock-phase-or-cap');
      const gapMs = nowMs - previousNowMs;
      maximumGapMs = maximumGapMs === null ? gapMs : Math.max(maximumGapMs, gapMs); samples++;
      const value = Object.freeze({ startNowMs, previousNowMs, gapMs, maximumGapMs, samples, fromPhase: previousPhase, toPhase: phase });
      previousNowMs = nowMs; previousPhase = phase; return value;
    },
    snapshot: () => ({ startNowMs, previousNowMs, maximumGapMs, samples, previousPhase })
  });
}
function violatesHeartbeat(snapshot) {
  return snapshot.samples >= 2 && snapshot.maximumGapMs > 250;
}
async function runIndependentCases({ names, run, cleanup, guard, record }) {
  let allPassed = true;
  for (const name of names) {
    record(name, { status: 'started' });
    let value;
    try { value = await run(name); }
    catch (error) { value = { status: 'failed', reason: String(error.message || error).slice(0, 400), cleanupWitness: false }; }
    if (!value || !['passed', 'failed'].includes(value.status)) throw Error('case-outcome-contract');
    record(name, value);
    if (value.status !== 'passed') allPassed = false;
    // A numerical/UI criterion failure may continue; unknown cleanup or changed inputs may not.
    try {
      await cleanup(name, value);
      record(name, { ...value, caseCleanup: 'passed' });
      await guard(); record(name, { postCaseGuards: 'passed' });
    } catch (error) {
      record(name, { status: 'failed', continuationBlocked: true, continuationReason: String(error.message || error).slice(0, 400) });
      throw error;
    }
  }
  return allPassed;
}
return Object.freeze({ PHASES, createHeartbeat, violatesHeartbeat, runIndependentCases });
});
