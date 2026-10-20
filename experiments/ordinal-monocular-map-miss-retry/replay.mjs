// SPDX-License-Identifier: MIT
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve, relative } from 'node:path';
import { isDeepStrictEqual as same } from 'node:util';
import { createStreamingCameraTracker as original } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/kernel/ordinal-monocular-streaming-tracking/tracker.mjs';
import { BROWSER_STREAMING_RESOURCES } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/runtime.mjs';
import { BROWSER_KERNEL_SHA256 } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/processing-id.mjs';
import { createStreamingCameraMissRetryTracker, MISS_RETRY_POLICY } from './tracker.mjs';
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
  must(target?.reason === MISS_RETRY_POLICY.eligibleReason && target.diagnostics.numerical.mappedSupport.mappedMatches >= 24, 'fixed-first-loss');
  const init = ledger.entries.filter(e => e.worker === target.worker).map(e => decodeMessage(e.callArguments)[0]).find(m => m.op === 'init');
  must(init?.processingImplementationSha256 === BROWSER_KERNEL_SHA256, 'init-processing');
  const source = init.source, identity = target.diagnostics.numerical.map;
  const construction = { epoch: source.epoch, ownerEpoch: identity.ownerEpoch, imageFrameId: source.frameId,
    pixelTransformId: source.imageTransformId, processingImplementationSha256: init.processingImplementationSha256,
    model: init.model, featureLineageContract: 'monotonic-mint/v1' };
  const hypotheticalOwner = 'miss-retry-experiment:fixed-first-map';
  const baseline = original(construction, BROWSER_STREAMING_RESOURCES);
  const candidate = createStreamingCameraMissRetryTracker({ ...construction, ownerEpoch: hypotheticalOwner }, BROWSER_STREAMING_RESOURCES);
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
    for (const field of ['counts', 'checks', 'landmarks', 'pendingLandmarks', 'actualPnPCalls', 'successfulPnPFrames', 'acceptedRequests']) must(same(a[field], b[field]), 'candidate-prefix-geometry-parity');
    must(same(a.pose?.currentFromAnchor, b.pose?.currentFromAnchor) && same(a.pose?.worldFromCurrentCamera, b.pose?.worldFromCurrentCamera), 'candidate-prefix-pose-parity');
    prefixCount++; sequence = n.requestSequence; ordinal = n.readOrdinal;
    if (row.id === target.id) { must(a.phase === 'lost' && b.phase === 'retry-waiting' && b.pose === null, 'fixed-divergence'); lostCandidate = b; successfulBeforeLoss = a.successfulPnPFrames; break; }
    must(a.phase === b.phase && a.reason === b.reason, 'candidate-prefix-state-parity');
  }
  must(lostCandidate !== null && successfulBeforeLoss === 3, 'first-map-prefix');
  const extras = allResponses.filter(r => { const m = messages.get(`${r.worker}:${r.id}`); return r.worker === target.worker && m?.op === 'frame' && m.frame.epoch === source.epoch && m.frame.callbackSequence - 1 > ordinal; }).slice(0, 2);
  must(extras.length === 2, 'two-fresh-inputs');
  must(extras.every(r => messages.get(`${r.worker}:${r.id}`).observations.state === 'observed'), 'next-input-not-observed');
  const resultRows = []; let final = lostCandidate;
  for (const [index, row] of extras.entries()) {
    const m = messages.get(`${row.worker}:${row.id}`), nextOrdinal = m.frame.callbackSequence - 1, skipped = nextOrdinal - ordinal - 1;
    sequence++; const before = candidate.snapshot().actualPnPCalls;
    const a = baseline.accept(input(m, identity.ownerEpoch, sequence, skipped));
    final = candidate.accept(input(m, hypotheticalOwner, sequence, skipped));
    must(a.phase === 'lost' && a.pose === null && a.actualPnPCalls === target.tracking.actualPnPCalls, 'original-terminal-baseline');
    resultRows.push({ additionalObservedInput: index + 1, originalPhase: a.phase, originalPosePresent: false,
      candidatePhase: final.phase, candidateReason: final.reason, candidatePosePresent: final.pose !== null,
      actualCandidatePnPCallsThisInput: final.actualPnPCalls - before, mappedSupport: final.counts ?? null,
      successfulPnPFrames: final.successfulPnPFrames, missRetry: final.missRetry }); ordinal = nextOrdinal;
  }
  verify(); must(hash(read(p.ledger.path)) === p.ledger.sha256 && hash(read(p.trace.path)) === p.trace.sha256, 'input-mutated');
  const output = { schema: 'walkthu-fixed-first-map-miss-retry-safe/v1', policy: MISS_RETRY_POLICY,
    prefix: { capturedNumericalInputs: prefixCount, capturedPublicPhaseReasonCountParity: true, candidateNumericGeometryParityBeforeDivergence: true,
      ownerLabelComparison: 'candidate uses its own declared hypothetical owner/request domain; geometry and clocks unchanged', successfulPnPFramesBeforeLoss: successfulBeforeLoss },
    firstMiss: { phase: lostCandidate.phase, reason: lostCandidate.reason, posePresent: false, mappedSupport: lostCandidate.counts, missRetry: lostCandidate.missRetry },
    additionalInputs: resultRows, newSuccessfulPnPFrames: final.successfulPnPFrames - successfulBeforeLoss,
    scope: 'one original map plus exactly two later captured fresh observed inputs; no browser parity after divergence',
    hypotheticalRequestDomain: 'miss-retry-experiment:fixed-first-map/request-sequence',
    confirmationsAndRegistration: 'not-owned-or-tested-by-standalone-tracker', metricScale: null, physicalUp: null, walkingHeadingRad: null,
    pins: { executionPlanSha256: hash(planBody), sourceManifestSha256: hash(pinBody), ledgerSha256: hash(ledgerBody), traceSha256: hash(traceBody), sources: pins.sources, heldBeforeAndAfter: true } };
  writeFileSync(p.outputPath, JSON.stringify(output, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  process.stdout.write(JSON.stringify({ newSuccessfulPnPFrames: output.newSuccessfulPnPFrames, prefixInputs: prefixCount, additionalInputs: resultRows }) + '\n');
}
main().catch(error => { process.stderr.write(`retry-failed:${/^[a-z-]+$/.test(error?.message) ? error.message : 'unclassified'}\n`); process.exitCode = 1; });
