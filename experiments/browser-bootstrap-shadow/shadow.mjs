// SPDX-License-Identifier: MIT
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, relative } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const root = fileURLToPath(new URL('../../', import.meta.url));
const gauge = 'apps/web/src/components/viewer/indoor-tracking/browser-gauge/';
const require = createRequire(import.meta.url);
const hash = body => createHash('sha256').update(body).digest('hex');
const equal = isDeepStrictEqual;
const must = (condition, code) => { if (!condition) throw Error(code); };
const inc = (counts, key) => { counts[key] = (counts[key] ?? 0) + 1; };
const key = row => `${row.worker}:${row.id}`;
const ageBin = n => n === 1 ? '1' : n <= 7 ? '2-7' : n <= 15 ? '8-15' : n <= 31 ? '16-31' : n <= 63 ? '32-63' : '64+';
const commonBin = n => n <= 31 ? '24-31' : n <= 47 ? '32-47' : n <= 63 ? '48-63' : '64-80';
function bounded(path, maximum) {
  must(statSync(path).isFile() && statSync(path).size <= maximum, 'file-cap');
  return readFileSync(path);
}

/** Observational baseline only. All input graphs and private geometry stay in memory. */
export async function analyzeLedger(ledger, trace, onVerifiedPreSeedInput = null) {
  const { decodeMessage } = require(resolve(root, 'docs/research/browser-gauge-actual-viewer/harness-v10/input-ledger.cjs'));
  const { createStreamingMonocularBootstrap } = await import(pathToFileURL(resolve(root, gauge + 'kernel/ordinal-monocular-streaming-bootstrap/bootstrap.mjs')));
  const { BROWSER_STREAMING_RESOURCES } = await import(pathToFileURL(resolve(root, gauge + 'runtime.mjs')));
  const { BROWSER_KERNEL_SHA256 } = await import(pathToFileURL(resolve(root, gauge + 'processing-id.mjs')));
  must(ledger?.schema === 'walkthu-authored-worker-input-ledger/v1' &&
    ledger.scope === 'authored-cloud-Canvas-only-never-customer-or-phone-traces', 'ledger-scope');
  const summary = ledger.summary;
  must(summary?.complete === true && summary.sealed === true && summary.failures?.length === 0 &&
    ledger.boundary?.cleanupTailQualified === true && ledger.boundary.activeGaugeWorkersAtSeal === 0, 'ledger-incomplete');
  must(Array.isArray(ledger.entries) && ledger.entries.length <= 4096 &&
    summary.attemptedMessages === ledger.entries.length && summary.capturedMessages === ledger.entries.length &&
    summary.normalPostReturns === ledger.entries.length && summary.postThrows === 0, 'ledger-counts');
  must(Array.isArray(trace?.rows) && trace.rows.length <= 4096 && trace.overflow === false &&
    Array.isArray(trace.violations) && trace.violations.length === 0, 'trace-incomplete');
  const requests = new Map(), responses = new Map();
  for (const row of trace.rows) {
    if (!['request', 'response'].includes(row.direction)) continue;
    const map = row.direction === 'request' ? requests : responses;
    must(Number.isSafeInteger(row.worker) && typeof row.id === 'string' && !map.has(key(row)), 'duplicate-trace-join');
    map.set(key(row), row);
  }
  must(requests.size === ledger.entries.length, 'request-ledger-count');
  const workers = new Map(), used = new Set(), optionsHashes = new Set();
  const totals = { messages: ledger.entries.length, joinedResponses: 0, unansweredTailPosts: 0,
    workers: 0, maps: 0, preSeedInputs: 0, unknownPreSeedInputs: 0, seededPreSeedInputs: 0,
    waitingParity: 0, seedParity: 0, terminalParity: 0, postSeedInputsExcluded: 0,
    postSeedAbsencesExcluded: 0, solverAttempts: 0, repeatedAnchorRuns: 0,
    repeatedAnchorAttempts: 0, longestSameAnchorRun: 0 };
  const byPhaseReason = {}, acceptedDeliveryAgeBins = {}, sourceOrdinalAgeBins = {}, commonCountBins = {}, runBins = {};
  const repeatedRunsByAuthoredRequestPhase = Object.create(null);
  const finishRun = map => {
    if (!map?.runLength) return;
    inc(runBins, ageBin(map.runLength));
    totals.longestSameAnchorRun = Math.max(totals.longestSameAnchorRun, map.runLength);
    if (map.runLength > 1) {
      totals.repeatedAnchorRuns++; totals.repeatedAnchorAttempts += map.runLength;
      for (const [phase, counts] of Object.entries(map.runPhases)) {
        const stat = repeatedRunsByAuthoredRequestPhase[phase] ??= { runsTouchingPhase: 0, attempts: 0, rejectedAttempts: 0, maximumAttemptsFromPhaseInOneRun: 0 };
        stat.runsTouchingPhase++; stat.attempts += counts.attempts; stat.rejectedAttempts += counts.rejected;
        stat.maximumAttemptsFromPhaseInOneRun = Math.max(stat.maximumAttemptsFromPhaseInOneRun, counts.attempts);
      }
    }
    map.runLength = 0;
    map.runPhases = Object.create(null);
  };
  for (let index = 0; index < ledger.entries.length; index++) {
    const entry = ledger.entries[index];
    must(entry.sequence === index + 1 && entry.postOutcome?.state === 'returned', 'post-sequence-or-outcome');
    const args = decodeMessage(entry.callArguments), message = args?.[0];
    must(Array.isArray(args) && message?.protocol === 'walkthu-browser-camera-gauge-worker/v1' &&
      typeof message.id === 'string', 'message-contract');
    const joinedKey = key({ worker: entry.worker, id: message.id });
    const request = requests.get(joinedKey), response = responses.get(joinedKey);
    must(request && !used.has(joinedKey) && request.op === message.op && equal(request.owner, message.owner), 'request-join');
    used.add(joinedKey);
    if (message.op === 'frame') must(equal(request.frame, message.frame) &&
      request.featureCount === message.observations?.observations?.length && request.featureState === message.observations?.state, 'frame-join');
    if (message.op === 'init') must(equal(request.source, message.source), 'init-source-join');
    if (message.op === 'confirm') must(equal(request.sourceRef, message.currentSource) && equal(request.proof, message.parentReceiptProof), 'confirm-join');
    if (message.op === 'level') must(equal(request.level, message.level ?? null), 'level-join');
    if (message.op === 'init') {
      must(!workers.has(entry.worker) && message.processingImplementationSha256 === BROWSER_KERNEL_SHA256, 'worker-init');
      const s = message.source;
      const construction = { epoch: s.epoch, ownerEpoch: message.owner.ownerEpoch, imageFrameId: s.frameId,
        pixelTransformId: s.imageTransformId, processingImplementationSha256: message.processingImplementationSha256,
        model: message.model, featureLineageContract: 'monotonic-mint/v1' };
      workers.set(entry.worker, { construction, source: s, owner: message.owner, map: null, ingress: 0, unanswered: false });
      optionsHashes.add(hash(JSON.stringify(construction))); totals.workers++;
    }
    const worker = workers.get(entry.worker);
    must(worker && equal(worker.owner, message.owner), 'worker-owner');
    if (!response) {
      // A complete pre-post ledger can end in a post whose Worker was terminated.
      // Preserve this unknown tail; do not manufacture a numerical delivery.
      worker.unanswered = true; totals.unansweredTailPosts++; continue;
    }
    must(!worker.unanswered && response.id === message.id && equal(response.owner, message.owner), 'response-after-unobserved-post');
    totals.joinedResponses++;
    if (message.op !== 'frame') continue;
    const d = response.diagnostics, n = d?.numerical, f = message.frame, a = message.observations;
    must(d?.protocol === 'walkthu-browser-gauge-safe-diagnostics/v1' && d.ingress?.validated === true &&
      n?.requestDomain === 'browser-numerical-plan-deliveries/v1', 'frame-diagnostics-unavailable');
    worker.ingress++;
    const ordinal = f.callbackSequence - 1;
    must(d.ingress.requestSequence === worker.ingress && d.ingress.readOrdinal === ordinal &&
      equal(n.map, response.numericalMap) && response.currentSource?.sourceReadOrdinal === ordinal &&
      response.currentSource.callbackSequence === f.callbackSequence &&
      response.currentSource.receiptPerformanceMs === f.receiptClock.value, 'ingress-join');
    const identity = n.map;
    must(Number.isSafeInteger(identity?.generation) && identity.generation >= 0 && typeof identity.ownerEpoch === 'string', 'map-identity');
    let map = worker.map;
    if (!map || identity.generation !== map.generation) {
      must((!map && identity.generation === 0 && identity.ownerEpoch === worker.owner.ownerEpoch) ||
        (map && identity.generation === map.generation + 1 && map.restartPending === true), 'map-generation-order');
      if (map) finishRun(map);
      const shadow = createStreamingMonocularBootstrap({ ...worker.construction, ownerEpoch: identity.ownerEpoch }, BROWSER_STREAMING_RESOURCES);
      map = worker.map = { generation: identity.generation, ownerEpoch: identity.ownerEpoch,
        shadow, sequence: 0, ordinal: -1, completed: false, restartPending: false, runLength: 0, lastAnchor: null, runPhases: Object.create(null) };
      totals.maps++;
    }
    must(identity.ownerEpoch === map.ownerEpoch, 'map-owner-conflict');
    map.restartPending = identity.restartPending;
    if (n.delivered === false) {
      must(map.completed && a.state !== 'observed' && response.reason === 'browser-current-measurement-unavailable' &&
        response.tracking === null && n.requestSequence === null && n.readOrdinal === null && n.skippedReadAttempts === null &&
        n.lastDeliveredRequestSequence === map.sequence && n.lastDeliveredReadOrdinal === map.ordinal &&
        n.currentInputConsumed === false && n.pnpCallsThisInput === 0, 'absence-route');
      totals.postSeedAbsencesExcluded++; continue;
    }
    must(n.delivered === true && n.currentInputConsumed === true && n.requestSequence === map.sequence + 1 &&
      n.readOrdinal === ordinal && n.skippedReadAttempts === ordinal - map.ordinal - 1 &&
      n.lastDeliveredRequestSequence === n.requestSequence && n.lastDeliveredReadOrdinal === ordinal, 'numerical-join');
    const input = { protocol: 'walkthu-browser-monocular-ordinal/v1', epoch: worker.source.epoch, ownerEpoch: map.ownerEpoch,
      requestId: `${map.ownerEpoch}:request:${n.requestSequence}`, requestSequence: n.requestSequence,
      readOrdinal: ordinal, skippedReadAttempts: n.skippedReadAttempts, imageFrameId: worker.source.frameId,
      processingImplementationSha256: message.processingImplementationSha256, pixelTransformId: worker.source.imageTransformId,
      modelKey: map.shadow.modelKey, width: worker.source.width, height: worker.source.height,
      axes: 'software-image-x-right-y-down-z-forward', receipt: { id: worker.source.receiptClockId, epoch: worker.source.epoch,
        unit: 'ms', semantics: 'receipt-only', beforeMs: f.receiptClock.value, afterMs: f.receiptClock.value },
      captureClock: null, rawCaptureTimestampNs: null, nativeFrameId: null, sourceCameraOrdinal: null,
      features: a.observations.map(p => ({ id: p.featureId, point: [p.x, p.y] })) };
    map.sequence = n.requestSequence; map.ordinal = ordinal;
    if (map.completed) { totals.postSeedInputsExcluded++; continue; }
    const before = map.shadow.snapshot().actualSolverCalls, result = map.shadow.accept(input), t = response.tracking;
    must(t && t.acceptedRequests === result.acceptedRequests && t.acceptedRequests === map.sequence &&
      t.actualPnPCalls === 0 && n.pnpCallsThisInput === 0, 'preseed-count-parity');
    if (result.phase === 'waiting') {
      must(t.phase === 'waiting' && n.heldPhase === 'waiting' && response.reason === result.reason && t.landmarks === 0, 'waiting-parity');
      totals.waitingParity++;
    } else if (result.phase === 'completed') {
      must(t.phase === 'provisional-seed' && n.heldPhase === 'provisional-seed' &&
        response.reason === 'owned-seed-awaiting-new-current-PnP' && t.landmarks === result.proposal?.points.length &&
        equal(result.proposal.current, input), 'seed-parity');
      totals.seedParity++; map.completed = true;
    } else {
      must(['failed', 'retired'].includes(result.phase) && t.phase === result.phase && response.reason === result.reason, 'terminal-parity');
      totals.terminalParity++;
    }
    totals.preSeedInputs++;
    if (onVerifiedPreSeedInput) {
      const observation = structuredClone({ key: `${entry.worker}:${map.generation}`, input,
        construction: { ...worker.construction, ownerEpoch: map.ownerEpoch },
        baselinePhase: result.phase, authoredRequestPhase: request.authoredPhase });
      const freeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
      onVerifiedPreSeedInput(freeze(observation));
    }
    if (a.state === 'unknown') totals.unknownPreSeedInputs++;
    if (a.state === 'seeded') totals.seededPreSeedInputs++;
    const delta = result.actualSolverCalls - before;
    must(delta === 0 || delta === 1, 'solver-call-budget');
    if (!delta) continue;
    const pair = result.attemptedPair ?? (result.proposal && { anchor: result.proposal.anchor, current: result.proposal.current,
      commonFeatures: result.checks.matches });
    must(pair && pair.commonFeatures >= 24 && pair.commonFeatures <= 80, 'attempt-pair');
    const phase = request.authoredPhase;
    must(typeof phase === 'string' && /^[a-zA-Z0-9 _-]{1,80}$/.test(phase) &&
      /^[a-zA-Z0-9:._-]{1,160}$/.test(result.reason), 'safe-category');
    inc(byPhaseReason, `${phase}:${result.reason}`); inc(acceptedDeliveryAgeBins, ageBin(pair.current.requestSequence - pair.anchor.requestSequence));
    inc(sourceOrdinalAgeBins, ageBin(pair.current.readOrdinal - pair.anchor.readOrdinal)); inc(commonCountBins, commonBin(pair.commonFeatures));
    if (map.lastAnchor === pair.anchor.requestSequence) map.runLength++;
    else { finishRun(map); map.lastAnchor = pair.anchor.requestSequence; map.runLength = 1; }
    const phaseCounts = map.runPhases[phase] ??= { attempts: 0, rejected: 0 };
    phaseCounts.attempts++; phaseCounts.rejected += result.phase === 'completed' ? 0 : 1;
    totals.solverAttempts++;
  }
  must(used.size === requests.size && totals.joinedResponses === responses.size, 'unmatched-trace-record');
  for (const worker of workers.values()) finishRun(worker.map);
  return { schema: 'walkthu-observational-bootstrap-shadow-safe/v1', baselineOnly: true, parityPassed: true,
    authority: 'reconstructed-preseed-deliveries-only-not-browser-runtime-confirmation-or-changed-policy-parity',
    totals, solverAttemptsByAuthoredRequestPhaseAndReason: byPhaseReason,
    anchorAgeInAcceptedDeliveries: acceptedDeliveryAgeBins, anchorAgeInSourceReadOrdinals: sourceOrdinalAgeBins,
    commonCountBins, sameAnchorRunLengthBins: runBins, repeatedRunsByAuthoredRequestPhase,
    runDefinition: 'consecutive solver attempts within one Worker/map; nonsolving reads do not break a run',
    constructionOptionSha256: [...optionsHashes].sort(), resourcePolicy: BROWSER_STREAMING_RESOURCES,
    processingImplementationSha256: BROWSER_KERNEL_SHA256, unavailable: ['unanswered tail numerical delivery',
      'postseed bootstrap evolution', 'confirmation clock parity', 'physical camera scale and direction', 'changed-policy prediction'] };
}

async function main() {
  const args = process.argv.slice(2), options = {};
  must(args.length === 14, 'arguments');
  for (let n = 0; n < args.length; n += 2) { must(args[n].startsWith('--') && !(args[n] in options), 'arguments'); options[args[n]] = args[n + 1]; }
  for (const name of ['ledger', 'trace', 'pins', 'output']) must(typeof options[`--${name}`] === 'string', 'arguments');
  for (const name of ['ledger', 'trace', 'pins']) must(/^[a-f0-9]{64}$/.test(options[`--${name}-sha256`]), 'arguments');
  const pinBody = bounded(options['--pins'], 1048576);
  must(hash(pinBody) === options['--pins-sha256'], 'pins-digest');
  const pins = JSON.parse(pinBody);
  must(pins.schema === 'walkthu-bootstrap-shadow-source-pins/v1' && Array.isArray(pins.sources) && pins.sources.length <= 64, 'pins-schema');
  const required = [gauge + 'runtime.mjs', gauge + 'kernel/ordinal-monocular-streaming-bootstrap/bootstrap.mjs',
    gauge + 'processing-id.mjs', 'docs/research/browser-gauge-actual-viewer/harness-v10/input-ledger.cjs',
    'experiments/browser-bootstrap-shadow/shadow.mjs'];
  must(required.every(path => pins.sources.some(pin => pin.path === path)), 'pins-required');
  function verifySources() {
    for (const pin of pins.sources) {
      const path = resolve(root, pin.path);
      must(!relative(root, path).startsWith('..') && /^[a-f0-9]{64}$/.test(pin.sha256) &&
        hash(bounded(path, 2097152)) === pin.sha256, 'source-pin');
    }
  }
  verifySources();
  const ledgerBody = bounded(options['--ledger'], 33554432), traceBody = bounded(options['--trace'], 33554432);
  must(hash(ledgerBody) === options['--ledger-sha256'] && hash(traceBody) === options['--trace-sha256'], 'input-digest');
  const result = await analyzeLedger(JSON.parse(ledgerBody), JSON.parse(traceBody));
  verifySources();
  must(hash(bounded(options['--ledger'], 33554432)) === options['--ledger-sha256'] &&
    hash(bounded(options['--trace'], 33554432)) === options['--trace-sha256'], 'input-mutated');
  result.pins = { sourceManifestSha256: hash(pinBody), ledgerSha256: hash(ledgerBody), traceSha256: hash(traceBody),
    sources: pins.sources, sourceHeldBeforeAndAfter: true, inputHeldBeforeAndAfter: true };
  const output = JSON.stringify(result, null, 2) + '\n'; must(Buffer.byteLength(output) <= 262144, 'output-cap');
  writeFileSync(options['--output'], output, { flag: 'wx', mode: 0o600 });
  process.stdout.write(JSON.stringify({ parityPassed: true, preSeedInputs: result.totals.preSeedInputs,
    solverAttempts: result.totals.solverAttempts, outputSha256: hash(output) }) + '\n');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { process.stderr.write(`shadow-failed:${/^[a-z-]+$/.test(error?.message) ? error.message : 'unclassified'}\n`); process.exitCode = 1; });
}
