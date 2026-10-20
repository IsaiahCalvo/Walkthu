// SPDX-License-Identifier: MIT
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, relative } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { analyzeLedger } from './shadow.mjs';
import { createStreamingMonocularBootstrap, STREAMING_BOOTSTRAP_POLICY } from './candidate-bootstrap.mjs';
import { BROWSER_STREAMING_RESOURCES } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/runtime.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url));
const sha = value => createHash('sha256').update(value).digest('hex');
const must = (condition, code) => { if (!condition) throw Error(code); };
const read = (path, cap) => { must(statSync(path).size <= cap, 'file-cap'); return readFileSync(path); };
const inc = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
async function main() {
  must(process.argv.length === 6 && process.argv[2] === '--plan' && process.argv[4] === '--plan-sha256', 'arguments');
  const body = read(process.argv[3], 1048576); must(sha(body) === process.argv[5], 'plan-digest');
  const p = JSON.parse(body); must(p.schema === 'walkthu-fixed-oldest-middle-prefix-experiment/v1', 'plan-schema');
  const pinsBody = read(p.sourcePins.path, 1048576); must(sha(pinsBody) === p.sourcePins.sha256, 'pins-digest');
  const pins = JSON.parse(pinsBody);
  function verify() {
    for (const pin of pins.sources) {
      const path = resolve(root, pin.path); must(!relative(root, path).startsWith('..') && sha(read(path, 2097152)) === pin.sha256, 'source-pin');
    }
  }
  verify();
  const ledgerBody = read(p.ledger.path, 33554432), traceBody = read(p.trace.path, 33554432), baselineBody = read(p.baseline.path, 262144);
  must(sha(ledgerBody) === p.ledger.sha256 && sha(traceBody) === p.trace.sha256 && sha(baselineBody) === p.baseline.sha256, 'input-digest');
  const observations = [], baseline = await analyzeLedger(JSON.parse(ledgerBody), JSON.parse(traceBody), row => observations.push(row));
  const prior = JSON.parse(baselineBody); delete prior.pins;
  must(isDeepStrictEqual(prior, JSON.parse(JSON.stringify(baseline))), 'unchanged-baseline-parity');
  must(observations.length === p.originalPreSeedInputCount && observations.length === baseline.totals.preSeedInputs, 'fixed-prefix-denominator');
  const maps = new Map(), reasons = Object.create(null), phases = Object.create(null);
  let consumed = 0, attempts = 0, stoppedAfterOwnProposal = 0;
  for (const row of observations) {
    let map = maps.get(row.key);
    if (!map) { map = { tracker: createStreamingMonocularBootstrap(row.construction, BROWSER_STREAMING_RESOURCES),
      proposedAt: null, baselineSeedAt: null, boundaryReached: false }; maps.set(row.key, map); }
    must(!map.boundaryReached, 'original-boundary-reused');
    if (row.baselinePhase === 'completed') { map.baselineSeedAt = row.input.requestSequence; map.boundaryReached = true; }
    if (map.proposedAt !== null) { stoppedAfterOwnProposal++; continue; }
    const before = map.tracker.snapshot().actualSolverCalls, result = map.tracker.accept(row.input);
    consumed++; const delta = result.actualSolverCalls - before; must(delta === 0 || delta === 1, 'single-solve-budget'); attempts += delta;
    if (delta) inc(reasons, `${row.authoredRequestPhase}:${result.reason}`);
    if (result.phase === 'completed') { map.proposedAt = row.input.requestSequence; inc(phases, row.authoredRequestPhase); }
    else must(result.phase === 'waiting', 'candidate-terminal-failure');
  }
  const comparison = { originalMaps: maps.size, originalPreSeedInputs: observations.length, candidateConsumedInputs: consumed,
    originalBaselineSeedMaps: 0, candidateProposalMaps: 0, earlierThanOriginalSeed: 0, sameAsOriginalSeed: 0,
    noCandidateByOriginalSeedBoundary: 0, proposedOnOriginalNoSeedPrefix: 0, neitherProposed: 0,
    inputsExcludedAfterCandidateOwnProposal: stoppedAfterOwnProposal, candidateSolverAttempts: attempts };
  for (const map of maps.values()) {
    if (map.baselineSeedAt !== null) comparison.originalBaselineSeedMaps++;
    if (map.proposedAt !== null) comparison.candidateProposalMaps++;
    if (map.baselineSeedAt !== null && map.proposedAt !== null) {
      must(map.proposedAt <= map.baselineSeedAt, 'beyond-original-boundary');
      comparison[map.proposedAt < map.baselineSeedAt ? 'earlierThanOriginalSeed' : 'sameAsOriginalSeed']++;
    } else if (map.baselineSeedAt !== null) comparison.noCandidateByOriginalSeedBoundary++;
    else comparison[map.proposedAt !== null ? 'proposedOnOriginalNoSeedPrefix' : 'neitherProposed']++;
  }
  verify(); must(sha(read(p.ledger.path, 33554432)) === p.ledger.sha256 && sha(read(p.trace.path, 33554432)) === p.trace.sha256, 'input-mutated');
  const output = { schema: 'walkthu-fixed-oldest-middle-prefix-safe-result/v1', policy: STREAMING_BOOTSTRAP_POLICY,
    scope: 'original-preseed-prefixes-only-stop-at-own-proposal-or-original-seed-boundary',
    unchangedBaselineParity: true, comparison, attemptReasonsByAuthoredRequestPhase: reasons, proposalAuthoredRequestPhases: phases,
    policyImprovementQualified: false, futurePnPAndViewerBehavior: 'not-executed-or-inferred',
    pins: { executionPlanSha256: sha(body), sourceManifestSha256: sha(pinsBody), ledgerSha256: sha(ledgerBody), traceSha256: sha(traceBody), baselineSafeSha256: sha(baselineBody), sources: pins.sources, heldBeforeAndAfter: true } };
  writeFileSync(p.outputPath, JSON.stringify(output, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  process.stdout.write(JSON.stringify({ unchangedBaselineParity: true, comparison }) + '\n');
}
main().catch(error => { process.stderr.write(`candidate-failed:${/^[a-z-]+$/.test(error?.message) ? error.message : 'unclassified'}\n`); process.exitCode = 1; });
