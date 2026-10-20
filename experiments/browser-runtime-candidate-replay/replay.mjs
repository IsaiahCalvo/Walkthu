// SPDX-License-Identifier: MIT
// Intentional kernel comparison on captured authored inputs, never a capture provider.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { replay, responseProjection } from '../browser-ledger-causal-replay/replay.mjs';

const hash = body => crypto.createHash('sha256').update(body).digest('hex');
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
export function migrateProcessing(message, from, to) {
  assert.match(from, /^[a-f0-9]{64}$/); assert.match(to, /^[a-f0-9]{64}$/); assert.notEqual(from, to);
  const next = structuredClone(message);
  if (['init', 'frame'].includes(message.op)) {
    assert(own(message, 'processingImplementationSha256'));
    assert.equal(message.processingImplementationSha256, from);
    next.processingImplementationSha256 = to;
    const restored = structuredClone(next); restored.processingImplementationSha256 = from;
    assert.deepEqual(restored, message, 'only the declared kernel identity may change');
  } else assert.deepEqual(next, message);
  return next;
}

export function candidateReplay({ ledger, baselineRaw, decodeMessage, createRuntime, from, to }) {
  const bySequence = new Map(ledger.entries.map(entry => [entry.sequence, entry]));
  const runtimes = new Map(), raw = [];
  // Eligibility is the original replay's complete per-Worker pre-confirmation,
  // pre-missing-response prefix. Candidate outcomes never select input coverage.
  for (const row of baselineRaw) {
    const entry = bySequence.get(row.inputSequence); assert(entry); assert.equal(entry.worker, row.worker);
    const args = decodeMessage(entry.callArguments); assert(Array.isArray(args));
    const original = args[0], originalBefore = structuredClone(original), message = migrateProcessing(original, from, to);
    assert.notEqual(message.op, 'confirm', 'unknown confirmation time must remain excluded');
    assert.equal(message.id, row.result.id);
    if (message.op === 'init') {
      assert(!runtimes.has(row.worker)); runtimes.set(row.worker, createRuntime({ now: () => 0 }));
    }
    assert(runtimes.has(row.worker));
    const result = runtimes.get(row.worker).accept(message);
    assert.equal(result.id, message.id);
    assert.equal(result.metricScale, null); assert.equal(result.positionM, null);
    assert.equal(result.physicalUp, null); assert.equal(result.walkingHeadingRad, null);
    assert.equal(result.calibrationQualified, false); assert.equal(result.hardwareQualified, false);
    if (!result.canConfirmCurrent) assert.equal(result.conditionalPlan, null);
    if (result.tracking?.phase === 'retry-waiting') {
      assert.equal(result.canConfirmCurrent, false); assert.equal(result.conditionalPlan, null);
    }
    raw.push({ worker: row.worker, inputSequence: row.inputSequence, result });
    assert.deepEqual(args[0], originalBefore, 'original decoded message remains untouched');
  }
  return raw;
}

export function aggregate(rows, ledger, decodeMessage) {
  const ops = new Map(ledger.entries.map(entry => [entry.sequence, decodeMessage(entry.callArguments)[0].op]));
  const reasons = {}, phases = {}, streams = new Map();
  let frameReplies = 0, cameraGaugeReplies = 0, trackingPoseReplies = 0, provisionalSeedReplies = 0;
  let confirmableReplies = 0, retryWaitingReplies = 0, projectedReplies = 0, longestFrameTrackingRun = 0;
  let actualPnPCalls = 0, mapGenerationTransitions = 0;
  for (const row of rows) {
    const r = row.result, phase = r.tracking?.phase ?? 'no-current-tracking';
    reasons[r.reason] = (reasons[r.reason] ?? 0) + 1; phases[phase] = (phases[phase] ?? 0) + 1;
    if (ops.get(row.inputSequence) !== 'frame') continue;
    frameReplies++;
    if (r.kind === 'camera-gauge') cameraGaugeReplies++;
    const accepted = r.kind === 'camera-gauge' && phase === 'tracking';
    if (accepted) trackingPoseReplies++;
    if (r.kind === 'camera-gauge' && phase === 'provisional-seed') provisionalSeedReplies++;
    if (r.canConfirmCurrent) confirmableReplies++;
    if (phase === 'retry-waiting') retryWaitingReplies++;
    if (r.conditionalPlan !== null) projectedReplies++;
    const current = streams.get(row.worker) ?? { run: 0, generation: null };
    if (current.generation !== null && r.numericalMap.generation !== current.generation) { mapGenerationTransitions++; current.run = 0; }
    current.generation = r.numericalMap.generation;
    current.run = accepted ? current.run + 1 : 0;
    longestFrameTrackingRun = Math.max(longestFrameTrackingRun, current.run); streams.set(row.worker, current);
    const calls = r.diagnostics?.numerical?.pnpCallsThisInput;
    assert(calls === null || Number.isSafeInteger(calls) && calls >= 0);
    actualPnPCalls += calls ?? 0;
  }
  return { replies: rows.length, frameReplies, cameraGaugeReplies, trackingPoseReplies, provisionalSeedReplies,
    confirmableReplies, retryWaitingReplies, projectedReplies, longestFrameTrackingRun,
    actualPnPCalls, mapGenerationTransitions, reasons, phases };
}

let ownedOutput = null;
async function main() {
  const [manifestPath, manifestHash, ledgerPath, tracePath, outputArg] = process.argv.slice(2);
  assert(manifestPath && manifestHash && ledgerPath && tracePath && outputArg);
  const read = (filename, cap = 33554432) => { assert(fs.statSync(filename).size <= cap); return fs.readFileSync(filename); };
  const manifestBody = read(manifestPath); assert.equal(hash(manifestBody), manifestHash);
  const manifest = JSON.parse(manifestBody); assert.equal(manifest.schema, 'walkthu-browser-runtime-candidate-source-pins/v1');
  const output = path.resolve(outputArg);
  for (const root of [manifest.baselineRoot, manifest.candidateRoot]) {
    const relative = path.relative(root, output); assert(relative.startsWith('..' + path.sep) || path.isAbsolute(relative));
  }
  assert(!fs.existsSync(output)); fs.mkdirSync(output, { mode: 0o700 }); ownedOutput = output;
  const verify = () => { for (const pin of manifest.pins) assert.equal(hash(read(pin.path)), pin.sha256, 'source held'); };
  verify();
  const ledgerBody = read(ledgerPath), traceBody = read(tracePath), ledger = JSON.parse(ledgerBody), trace = JSON.parse(traceBody);
  const gauge = 'apps/web/src/components/viewer/indoor-tracking/browser-gauge/';
  const load = (root, name) => import(pathToFileURL(path.join(root, gauge, name)));
  const oldRuntime = await load(manifest.baselineRoot, 'runtime.mjs'), currentRuntime = await load(manifest.candidateRoot, 'runtime.mjs');
  const from = (await load(manifest.baselineRoot, 'processing-id.mjs')).BROWSER_KERNEL_SHA256;
  const to = (await load(manifest.candidateRoot, 'processing-id.mjs')).BROWSER_KERNEL_SHA256;
  assert.equal(from, '5051114808a3fbd0559ce4bf86a03fce411a5f0079ccbcf7c104bcef0e4cc42b');
  assert.equal(to, 'a174126cd64298b9543b02bcf21d1aaf6f6e27117a778abf02b3eec457a051ec');
  const { decodeMessage } = createRequire(import.meta.url)(path.join(manifest.baselineRoot, 'docs/research/browser-gauge-actual-viewer/harness-v10/input-ledger.cjs'));
  const baseline = replay({ ledger, trace, decodeMessage, createRuntime: oldRuntime.createBrowserGaugeRuntime,
    protocol: oldRuntime.BROWSER_GAUGE_PROTOCOL, processingIdentity: from });
  const candidate = candidateReplay({ ledger, baselineRaw: baseline.raw, decodeMessage,
    createRuntime: currentRuntime.createBrowserGaugeRuntime, from, to });
  assert.equal(candidate.length, baseline.raw.length);
  let changedReplies = 0;
  for (let i = 0; i < candidate.length; i++) {
    assert.equal(candidate[i].inputSequence, baseline.raw[i].inputSequence);
    assert.equal(candidate[i].worker, baseline.raw[i].worker);
    if (!crypto.timingSafeEqual(crypto.createHash('sha256').update(JSON.stringify(responseProjection(candidate[i].result))).digest(),
      crypto.createHash('sha256').update(JSON.stringify(responseProjection(baseline.raw[i].result))).digest())) changedReplies++;
  }
  verify(); assert.equal(hash(read(ledgerPath)), hash(ledgerBody)); assert.equal(hash(read(tracePath)), hash(traceBody));
  const rawBody = JSON.stringify({ baseline: baseline.raw, candidate }) + '\n';
  fs.writeFileSync(path.join(output, 'raw-comparison.json'), rawBody, { mode: 0o600, flag: 'wx' });
  const safe = { schema: 'walkthu-browser-runtime-candidate-replay/v1', baselineCommit: manifest.baselineCommit,
    candidateCommit: manifest.candidateCommit, baselineProcessingIdentity: from, candidateProcessingIdentity: to,
    sourcePins: manifest.pins.length, sourcePinsHeld: true, manifestSha256: hash(manifestBody),
    ledgerSha256: hash(ledgerBody), traceSha256: hash(traceBody), rawComparisonSha256: hash(rawBody),
    eligibility: baseline.safe, changedReplies, baseline: aggregate(baseline.raw, ledger, decodeMessage),
    candidate: aggregate(candidate, ledger, decodeMessage),
    inputMigration: 'Only top-level processingImplementationSha256 on init/frame; all clocks, frame/feature graphs, IDs, models and source order unchanged.',
    evidenceLimits: ['Authored generated cloud camera input, not physical phone accuracy.',
      'Candidate executes on fixed baseline-delivered prefixes; no original Worker timing or capture throughput reproduction.',
      'No confirmations replayed or injected; no plan registration or accuracy claim.',
      'Confirmable reply counts are runtime flags, not eligibility inside the actual fixed browser confirmation windows or original receipt-age deadlines.',
      'Fixed captured features cannot measure changed-policy frontend feedback in a live browser.',
      'A processing identity migration is intentional, not a claim of unchanged-runtime recorded-response equality.'] };
  fs.writeFileSync(path.join(output, 'safe-result.json'), JSON.stringify(safe, null, 2) + '\n', { flag: 'wx' });
  process.stdout.write(JSON.stringify(safe) + '\n');
}
if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  main().catch(error => {
    if (ownedOutput) fs.writeFileSync(path.join(ownedOutput, 'error.txt'), String(error.stack) + '\n', { mode: 0o600, flag: 'wx' });
    console.error('candidate replay failed; inspect retained private error'); process.exitCode = 1;
  });
}
