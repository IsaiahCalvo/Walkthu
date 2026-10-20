// SPDX-License-Identifier: MIT
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve, relative } from 'node:path';
import { isDeepStrictEqual as same } from 'node:util';
import { createStreamingCameraTracker as original } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/kernel/ordinal-monocular-streaming-tracking/tracker.mjs';
import { createStreamingFrameOwner } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/kernel/ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
import { BROWSER_STREAMING_RESOURCES } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/runtime.mjs';
import { BROWSER_KERNEL_SHA256 } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/processing-id.mjs';
import { createStreamingCameraTracker as candidateFactory } from './tracker.mjs';
const EXPERIMENT_POLICY = Object.freeze({initialRatioAdmission:'removed-only-before-refinement',minimumInitialSupport:24,finalFullCohortAcceptance:'unchanged',tracker:'legacy-hard-loss-no-retry'});
const root = fileURLToPath(new URL('../../', import.meta.url));
const { decodeMessage } = createRequire(import.meta.url)('../../docs/research/browser-gauge-actual-viewer/harness-v10/input-ledger.cjs');
const hash = b => createHash('sha256').update(b).digest('hex');
const must = (c, code) => { if (!c) throw Error(code); };
const read = (p, cap = 33554432) => { must(statSync(p).size <= cap, 'file-cap'); return readFileSync(p); };
async function main() {
  must(process.argv.length === 6 && process.argv[2] === '--plan' && process.argv[4] === '--plan-sha256', 'arguments');
  const planBody = read(process.argv[3], 1048576); must(hash(planBody) === process.argv[5], 'plan-hash'); const p = JSON.parse(planBody);
  const pinBody = read(p.sourcePins.path, 1048576); must(hash(pinBody) === p.sourcePins.sha256, 'pins-hash'); const pins = JSON.parse(pinBody);
  function verify() { for (const pin of pins.sources) { const path = resolve(root, pin.path); must(!relative(root, path).startsWith('..') && hash(read(path, 2097152)) === pin.sha256, 'source-pin'); } }
  verify(); const ledgerBody = read(p.ledger.path), traceBody = read(p.trace.path);
  must(hash(ledgerBody) === p.ledger.sha256 && hash(traceBody) === p.trace.sha256, 'input-hash');
  const ledger = JSON.parse(ledgerBody), trace = JSON.parse(traceBody);
  must(ledger.summary.complete && ledger.summary.sealed && ledger.summary.failures.length === 0 && trace.overflow === false, 'incomplete-input');
  const messages = new Map(), allResponses = trace.rows.filter(r => r.direction === 'response'), responses = allResponses.filter(r => r.diagnostics);
  for (const entry of ledger.entries) { const m = decodeMessage(entry.callArguments)[0], key = `${entry.worker}:${m.id}`; must(!messages.has(key) && entry.postOutcome.state === 'returned', 'input-join'); messages.set(key, m); }
  const target = responses.find(r => r.tracking?.phase === 'lost');
  must(target?.reason === 'pnp-insufficient-ransac-support' && target.diagnostics.numerical.mappedSupport.mappedMatches >= 24, 'fixed-first-loss');
  const init = ledger.entries.filter(e => e.worker === target.worker).map(e => decodeMessage(e.callArguments)[0]).find(m => m.op === 'init');
  must(init?.processingImplementationSha256 === BROWSER_KERNEL_SHA256, 'init-processing');
  const source = init.source, identity = target.diagnostics.numerical.map;
  const construction = { epoch: source.epoch, ownerEpoch: identity.ownerEpoch, imageFrameId: source.frameId,
    pixelTransformId: source.imageTransformId, processingImplementationSha256: init.processingImplementationSha256,
    model: init.model, featureLineageContract: 'monotonic-mint/v1' };
  const hypotheticalOwner = 'initializer-refinement-experiment:fixed-first-map';
  const baseline = original(construction, BROWSER_STREAMING_RESOURCES);
  const candidate = candidateFactory({ ...construction, ownerEpoch: hypotheticalOwner }, BROWSER_STREAMING_RESOURCES);
  function input(message, ownerEpoch, sequence, skipped) {
    const f = message.frame; must(f.epoch === source.epoch && f.frameId === source.frameId && f.imageTransformId === source.imageTransformId, 'source-context');
    return { protocol: 'walkthu-browser-monocular-ordinal/v1', epoch: source.epoch, ownerEpoch,
      requestId: `${ownerEpoch}:request:${sequence}`, requestSequence: sequence, readOrdinal: f.callbackSequence - 1, skippedReadAttempts: skipped,
      imageFrameId: source.frameId, processingImplementationSha256: message.processingImplementationSha256, pixelTransformId: source.imageTransformId,
      modelKey: baseline.modelKey, width: source.width, height: source.height, axes: 'software-image-x-right-y-down-z-forward',
      receipt: { id: source.receiptClockId, epoch: source.epoch, unit: 'ms', semantics: 'receipt-only', beforeMs: f.receiptClock.value, afterMs: f.receiptClock.value },
      captureClock: null, rawCaptureTimestampNs: null, nativeFrameId: null, sourceCameraOrdinal: null,
      features: message.observations.observations.map(v => ({ id: v.featureId, point: [v.x, v.y] })) };
  }
  must(identity.generation === 0 && identity.ownerEpoch === init.owner.ownerEpoch, 'first-map-only');
  const ingress = createStreamingFrameOwner(construction, BROWSER_STREAMING_RESOURCES);
  let ingressSequence = 0, ingressOrdinal = -1;
  function admit(row) {
    const m = messages.get(`${row.worker}:${row.id}`), next = m.frame.callbackSequence - 1;
    const n = row.diagnostics?.ingress;
    must(n?.validated === true && n.requestSequence === ingressSequence + 1 && n.readOrdinal === next && n.skippedReadAttempts === next - ingressOrdinal - 1, 'ingress-join');
    ingress.accept(input(m, identity.ownerEpoch, ++ingressSequence, next - ingressOrdinal - 1)); ingressOrdinal = next;
  }
  for (const row of allResponses) {
    const m = messages.get(`${row.worker}:${row.id}`);
    if (row.worker !== target.worker || m?.op !== 'frame') continue;
    admit(row); if (row.id === target.id) break;
  }
  let sequence = 0, ordinal = -1, prefixCount = 0, successfulBeforeLoss = 0, lostCandidate = null;
  for (const row of responses) {
    const n = row.diagnostics.numerical;
    if (row.worker !== target.worker || n.map.generation !== identity.generation) continue;
    must(n.delivered === true && n.currentInputConsumed === true, 'fixed-prefix-delivery');
    const m = messages.get(`${row.worker}:${row.id}`); must(m?.op === 'frame' && n.requestSequence === sequence + 1 && n.readOrdinal === m.frame.callbackSequence - 1 && n.skippedReadAttempts === n.readOrdinal - ordinal - 1, 'prefix-join');
    const a = baseline.accept(input(m, identity.ownerEpoch, n.requestSequence, n.skippedReadAttempts));
    const b = candidate.accept(input(m, hypotheticalOwner, n.requestSequence, n.skippedReadAttempts));
    must(a.phase === row.tracking.phase && a.reason === row.reason && a.landmarks === row.tracking.landmarks && a.actualPnPCalls === row.tracking.actualPnPCalls && a.acceptedRequests === row.tracking.acceptedRequests, 'captured-prefix-parity');
    if (n.mappedSupport) must(same(a.counts, n.mappedSupport), 'captured-support-parity');
    if (row.id !== target.id) {
    for (const field of ['counts', 'checks', 'landmarks', 'pendingLandmarks', 'actualPnPCalls', 'successfulPnPFrames', 'acceptedRequests']) must(same(a[field], b[field]), 'candidate-prefix-geometry-parity');
    must(same(a.pose?.currentFromAnchor, b.pose?.currentFromAnchor) && same(a.pose?.worldFromCurrentCamera, b.pose?.worldFromCurrentCamera), 'candidate-prefix-pose-parity');
    }
    prefixCount++; sequence = n.requestSequence; ordinal = n.readOrdinal;
    if (row.id === target.id) { must(a.phase === 'lost' && ['tracking','lost'].includes(b.phase), 'fixed-divergence'); lostCandidate = b; successfulBeforeLoss = a.successfulPnPFrames; break; }
    must(a.phase === b.phase && a.reason === b.reason, 'candidate-prefix-state-parity');
  }
  must(lostCandidate !== null && successfulBeforeLoss === 3, 'first-map-prefix');
  must(p.window?.maximumSubsequentFrames === 30 && p.window.maximumReceiptAgeFromFirstLossMs === 2000 && p.window.stopAtFirstTerminal === true, 'fixed-window');
  const lossMessage = messages.get(`${target.worker}:${target.id}`), firstLossReceipt = lossMessage.frame.receiptClock.value;
  const extras = allResponses.filter(r => { const m = messages.get(`${r.worker}:${r.id}`); return r.worker === target.worker && m?.op === 'frame' && m.frame.epoch === source.epoch && m.frame.callbackSequence - 1 > ordinal; });
  const bins = { '0-250': 0, '251-500': 0, '501-1000': 0, '1001-2000': 0 };
  const totals = { matchedFrames: 0, observedInputs: 0, absenceInputs: 0, unknownInputs: 0, seededInputs: 0, acceptedCurrentPoses: 0, terminalLosses: 0, actualPnPCalls: 0, maximumConsecutiveAccepted: 0 };
  const safeChecks = checks => Object.fromEntries(['matches', 'initialInliers', 'inliers', 'allCohortScored', 'ransacTrials'].map(key => [key, Number.isSafeInteger(checks?.[key]) && checks[key] >= 0 ? checks[key] : null]).concat([['refinementConverged', typeof checks?.refinement?.converged === 'boolean' ? checks.refinement.converged : null], ['refinementIterations', Number.isSafeInteger(checks?.refinement?.iterations) ? checks.refinement.iterations : null]]));
  const pnpChecks = [{ attempt: 'original-first-loss-input', checks: safeChecks(lostCandidate.checks) }];
  let final = lostCandidate, stopReason = 'matched-input-exhaustion', consecutive = lostCandidate.pose ? 1 : 0;
  totals.maximumConsecutiveAccepted = consecutive;
  if (!lostCandidate.pose) { totals.terminalLosses++; stopReason = 'first-terminal'; }
  for (const row of extras) {
    if (['lost','failed','retired'].includes(final.phase)) break;
    if (totals.matchedFrames === 30) { stopReason = 'frame-limit'; break; }
    const m = messages.get(`${row.worker}:${row.id}`), age = m.frame.receiptClock.value - firstLossReceipt;
    must(Number.isFinite(age) && age >= 0, 'receipt-order');
    if (age > 2000) { stopReason = 'receipt-window'; break; }
    admit(row); totals.matchedFrames++;
    bins[age <= 250 ? '0-250' : age <= 500 ? '251-500' : age <= 1000 ? '501-1000' : '1001-2000']++;
    const state = m.observations.state;
    must(['observed', 'unknown', 'seeded'].includes(state), 'frame-state');
    if (state !== 'observed') {
      // Runtime postseed absence admits ingress (including retirement), withholds
      // numerical delivery, and withdraws current output. No held pose is emitted.
      must(final.phase === 'tracking', 'absence-phase');
      totals.absenceInputs++; totals[state === 'unknown' ? 'unknownInputs' : 'seededInputs']++;
      consecutive = 0; continue;
    }
    totals.observedInputs++;
    const nextOrdinal = m.frame.callbackSequence - 1, skipped = nextOrdinal - ordinal - 1;
    sequence++; const before = candidate.snapshot().actualPnPCalls;
    const a = baseline.accept(input(m, identity.ownerEpoch, sequence, skipped));
    final = candidate.accept(input(m, hypotheticalOwner, sequence, skipped)); ordinal = nextOrdinal;
    must(a.phase === 'lost' && a.pose === null && a.actualPnPCalls === target.tracking.actualPnPCalls, 'original-terminal-baseline');
    totals.actualPnPCalls += final.actualPnPCalls - before;
    if (final.actualPnPCalls > before) pnpChecks.push({ attempt: `subsequent-${totals.matchedFrames}`, checks: safeChecks(final.checks) });
    if (final.pose !== null) { must(final.phase === 'tracking', 'current-pose-phase'); totals.acceptedCurrentPoses++; consecutive++; totals.maximumConsecutiveAccepted = Math.max(totals.maximumConsecutiveAccepted, consecutive); }
    else { consecutive = 0; }
    if (final.phase === 'lost' || final.phase === 'failed' || final.phase === 'retired') { must(final.pose === null, 'terminal-pose'); totals.terminalLosses++; stopReason = 'first-terminal'; break; }
  }
  verify(); must(hash(read(p.ledger.path)) === p.ledger.sha256 && hash(read(p.trace.path)) === p.trace.sha256, 'input-mutated');
  const output = { schema: 'walkthu-fixed-first-map-initializer-refinement-safe/v1', policy: EXPERIMENT_POLICY,
    prefix: { capturedNumericalInputs: prefixCount, capturedPublicPhaseReasonCountParity: true, candidateNumericGeometryParityBeforeOriginalLossInput: true,
      ownerLabelComparison: 'candidate uses its own declared hypothetical owner/request domain; geometry and clocks unchanged', successfulPnPFramesBeforeLoss: successfulBeforeLoss },
    originalFirstLossInputCandidate: { phase: lostCandidate.phase, reason: lostCandidate.reason, posePresent: lostCandidate.pose !== null, mappedSupport: lostCandidate.counts },
    pnpChecks, window: p.window, totals, receiptAgeBinsFromFirstLossMs: bins, stopReason, finalPhase: final.phase, finalReason: final.reason,
    newSuccessfulPnPFrames: final.successfulPnPFrames - successfulBeforeLoss,
    authorityOnAbsenceAndLoss: 'no-current-pose-output;standalone-does-not-own-confirmation-or-projection',
    scope: 'same first map;every matched frame counts;30 frames or 2000 original receipt milliseconds or first terminal;no browser parity after divergence',
    hypotheticalRequestDomain: 'initializer-refinement-experiment:fixed-first-map/request-sequence',
    confirmationsAndRegistration: 'not-owned-or-tested-by-standalone-tracker', metricScale: null, physicalUp: null, walkingHeadingRad: null,
    pins: { executionPlanSha256: hash(planBody), sourceManifestSha256: hash(pinBody), ledgerSha256: hash(ledgerBody), traceSha256: hash(traceBody), sources: pins.sources, heldBeforeAndAfter: true } };
  writeFileSync(p.outputPath, JSON.stringify(output, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  process.stdout.write(JSON.stringify({ newSuccessfulPnPFrames: output.newSuccessfulPnPFrames, prefixInputs: prefixCount, totals, stopReason, finalReason: final.reason }) + '\n');
}
main().catch(error => { process.stderr.write(`initializer-experiment-failed:${/^[a-z-]+$/.test(error?.message) ? error.message : 'unclassified'}\n`); process.exitCode = 1; });
