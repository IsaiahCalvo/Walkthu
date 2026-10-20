// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const sha = body => crypto.createHash('sha256').update(body).digest('hex');
const [planPath, expected] = process.argv.slice(2), planBody = fs.readFileSync(planPath);
assert.equal(sha(planBody), expected); const plan = JSON.parse(planBody);
assert.equal(plan.schema, 'walkthu-current-v4-recovery-case/v1');
const closureBody = fs.readFileSync(plan.closurePath); assert.equal(sha(closureBody), plan.closureSha256);
const m = JSON.parse(closureBody), bundle = m.bundleRoot;
const load = (role, name) => import(pathToFileURL(path.join(bundle, role, name)));
const verify = () => { for (const pin of m.pins) assert.equal(sha(fs.readFileSync(pin.path)), pin.sha256); };
verify();
const diagnostic = await load('diagnostic', m.entry), original = await load('original', m.entry);
const matcher = await load('diagnostic', 'experiments/visual-descriptor-recovery/matcher.mjs');
matcher.setDescriptorIntervention(plan.case === 'shuffle' ? 'shuffle' : 'none');
const { createPublicOrdinalInput } = await load('original', m.adapter);
const { normalizeCausalSourceJSON } = await load('original', m.normalizer);
const frontendBody = fs.readFileSync(m.frontendPlan.path); assert.equal(sha(frontendBody), m.frontendPlan.sha256);
const frontend = JSON.parse(frontendBody), journal = m.journals[plan.sourceCase], body = fs.readFileSync(journal.path);
assert.equal(body.length, journal.bytes); assert.equal(sha(body), journal.sha256);
const rows = body.toString().trimEnd().split('\n'); assert.equal(rows.length, plan.count);
const binding = createPublicOrdinalInput(frontend, plan.sourceCase);
const consumer = diagnostic.createStreamingCameraRecoveryOwner(binding.options);
const baseline = ['nominal', 'prefix'].includes(plan.case) ? original.createStreamingCameraRecoveryOwner(binding.options) : null;
const nominalBody = plan.case === 'nominal' ? null : fs.readFileSync(plan.nominalRaw);
if (nominalBody !== null) assert.equal(sha(nominalBody), plan.nominalRawSha256);
const nominalRows = nominalBody === null ? null : nominalBody.toString().trimEnd().split('\n');
let totalBytes = 0;
const output = fs.openSync(path.join(plan.output, 'raw.jsonl'), 'wx', 0o600);
const err = fs.openSync(path.join(plan.output, 'producer.stderr'), 'wx', 0o600);
const child = spawn(m.python, ['-B', path.join(bundle, 'original', m.producer), m.frontendPlan.path, m.frontendPlan.sha256, plan.sourceCase],
  { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1', MKL_NUM_THREADS: '1' } });
let buffer = Buffer.alloc(0), done = false, failure = null, stderrBytes = 0;
const waits = [], wake = () => { for (const next of waits.splice(0)) next(); };
child.stdout.on('data', bytes => { buffer = Buffer.concat([buffer, bytes]); if (buffer.length > 311300) { failure = Error('one-packet-cap'); child.kill('SIGTERM'); } wake(); });
child.stdout.on('end', () => { done = true; wake(); });
child.on('error', error => { failure = error; done = true; wake(); });
child.stderr.on('data', bytes => { stderrBytes += bytes.length; if (stderrBytes <= 16384) fs.writeSync(err, bytes); else { failure = Error('producer-stderr-cap'); child.kill('SIGTERM'); } });
const exit = new Promise(resolve => child.on('close', (code, signal) => resolve({ code, signal })));
const read = async count => { while (buffer.length < count) { if (failure) throw failure; if (done) throw Error('partial-pixel-packet'); await new Promise(resolve => waits.push(resolve)); } const result = buffer.subarray(0, count); buffer = buffer.subarray(count); return result; };
const summary = { schema: 'walkthu-current-v4-recovery-case-result/v1', case: plan.case, transactions: 0,
  inputAdmissionAdaptation: m.inputAdmissionAdaptation,
  sourceCommit: m.sourceCommit, journalSha256: journal.sha256, planSha256: expected, closureSha256: plan.closureSha256,
  ordinaryPoses: 0, recoveredPoses: 0, actualRecoveryPnPCalls: 0, maximumArchiveKeyframes: 0, maximumArchiveAssociations: 0,
  maximumMutualCandidates: 0, eligiblePostLossFeaturesAtLeast24: 0, eligiblePostLossDescriptorsAtLeast24: 0,
  currentOwnerOutputParity: 0, freshPrefixParity: 0, negativePreinterventionParity: 0,
  archiveComparisons: 0, forwardReasons: {}, backwardReasons: {}, currentDescriptorCounts: {}, mutualCandidateCounts: {},
  archiveViewDescriptorCounts: {}, extractionRejections: {}, phases: {}, reasons: {},
  physicalRevisitFalsePositiveRate: null, geometricAdversarialRejectionQualified: false };
const count = (table, key, n = 1) => { table[key] = (table[key] ?? 0) + n; };
let firstGray = null;
try {
  for (let index = 0; index < plan.count; index++) {
    const held = JSON.parse(rows[index]), length = (await read(4)).readUInt32LE(); assert(length > 0 && length <= 4096);
    const header = JSON.parse((await read(length)).toString()), pixels = await read(307200);
    assert.deepEqual(header, held.providedSource); assert.equal(sha(pixels), header.pixelsSha256);
    assert.deepEqual(header.K, m.virtualK); assert.equal(header.providedCalibrationSha256, m.calibration.sha256);
    const input = binding.accept(header, held.localPort); assert.deepEqual(input, held.input);
    const before = sha(Buffer.from(JSON.stringify(input))), gray = new Uint8Array(320 * 240);
    for (let j = 0; j < gray.length; j++) { const k = j * 4; assert.equal(pixels[k], pixels[k + 1]); assert.equal(pixels[k], pixels[k + 2]); assert.equal(pixels[k + 3], 255); gray[j] = pixels[k]; }
    if (index === 0) firstGray = new Uint8Array(gray);
    const selected = plan.case === 'wrong-image' && index >= 200 ? firstGray : gray;
    const result = consumer.accept(input, { width: 320, height: 240, data: selected });
    const { descriptorDiagnostics: d, ...ordinary } = result;
    assert.notEqual(result.phase, 'closed');
    if (baseline) { assert.deepEqual(ordinary, baseline.accept(input, { width: 320, height: 240, data: selected })); summary.currentOwnerOutputParity++; }
    assert.equal(sha(Buffer.from(JSON.stringify(input))), before);
    for (const field of ['metricPose', 'positionM', 'metricScale', 'physicalUp', 'physicalFloor', 'walkingHeadingRad', 'captureClock', 'nativeFrameId']) assert.equal(result[field], null);
    assert.equal(result.calibrationQualified, false); assert.equal(result.hardwareQualified, false);
    if (result.pose) { if (result.phase === 'recovered-tracking') summary.recoveredPoses++; else summary.ordinaryPoses++; }
    summary.transactions++; summary.actualRecoveryPnPCalls = result.actualRecoveryPnPCalls;
    summary.maximumArchiveKeyframes = Math.max(summary.maximumArchiveKeyframes, result.archiveKeyframes);
    summary.maximumArchiveAssociations = Math.max(summary.maximumArchiveAssociations, result.archiveAssociations);
    count(summary.phases, result.phase); count(summary.reasons, result.reason);
    if (result.originalTrackerPhase === 'lost' && d) {
      if (d.inputFeatures >= 24) summary.eligiblePostLossFeaturesAtLeast24++;
      if (d.descriptors >= 24) summary.eligiblePostLossDescriptorsAtLeast24++;
      count(summary.currentDescriptorCounts, d.descriptors);
      count(summary.archiveViewDescriptorCounts, JSON.stringify(d.archiveDescriptorsPerView));
      for (const [reason, n] of Object.entries(d.rejected)) count(summary.extractionRejections, reason, n);
      for (const match of d.matches) {
        summary.archiveComparisons++; summary.maximumMutualCandidates = Math.max(summary.maximumMutualCandidates, match.qualifiedCandidates);
        count(summary.mutualCandidateCounts, match.qualifiedCandidates);
        for (const [reason, n] of Object.entries(match.forward?.reasons ?? {})) count(summary.forwardReasons, reason, n);
        for (const [reason, n] of Object.entries(match.backward?.reasons ?? {})) count(summary.backwardReasons, reason, n);
      }
    }
    const comparable = normalizeCausalSourceJSON({ input, output: result }, binding);
    if (nominalRows && plan.case === 'prefix') { assert.equal(comparable, JSON.parse(nominalRows[index]).comparable); summary.freshPrefixParity++; }
    if (nominalRows && ['wrong-image', 'shuffle'].includes(plan.case) && index < 200) {
      const nominal = JSON.parse(nominalRows[index]); assert.deepEqual(ordinary, nominal.ordinary); summary.negativePreinterventionParity++;
    }
    const raw = Buffer.from(JSON.stringify({ input, output: result, ordinary, providedSource: header, comparable,
      descriptorImageMatchesCurrent: plan.case !== 'wrong-image' || index < 200,
      descriptorIntervention: plan.case === 'shuffle' ? 'cyclic-current-descriptor-bytes-only' : plan.case === 'wrong-image' && index >= 200 ? 'fixed-source-zero-image' : 'none' }) + '\n');
    assert(raw.length <= 262144); totalBytes += raw.length; assert(totalBytes <= 48 * 1024 * 1024);
    fs.writeSync(output, raw); child.stdin.write('A');
  }
  child.stdin.end(); const terminal = await exit; assert.equal(terminal.code, 0); assert.equal(stderrBytes, 0); assert.equal(buffer.length, 0); assert.equal(failure, null);
  if (['wrong-image', 'shuffle'].includes(plan.case)) assert.equal(summary.recoveredPoses, 0, 'adversarial recovered pose');
  verify(); assert.equal(sha(fs.readFileSync(journal.path)), journal.sha256);
  if (nominalBody !== null) assert.equal(sha(fs.readFileSync(plan.nominalRaw)), plan.nominalRawSha256);
  for (const item of [...m.frames.slice(0, plan.count), m.calibration, m.frontendPlan]) assert.equal(sha(fs.readFileSync(item.path)), item.sha256);
  summary.sourcePinsHeld = true; summary.pixelAndFeatureInputExact = true;
  summary.nominalComparisonSha256 = plan.nominalRawSha256;
  summary.rawSha256 = sha(fs.readFileSync(path.join(plan.output, 'raw.jsonl')));
  summary.evidenceLimits = ['Public provided virtual-camera pixels and sealed features, not phone accuracy or physical revisit truth.',
    'Current numerical/recovery body behind an exact three-literal provided-model research admission adaptation, not unmodified browser/a174 integration.',
    'Nominal/prefix telemetry-stripped outputs match a fresh current-source owner, not the historical backend.',
    'Wrong-image deliberately substitutes source-zero descriptor image after fixed input200; feature/header inputs remain untouched.',
    'Shuffle deliberately permutes descriptor bytes only after genuine archive construction; no raw feature/ID binding is supplied.',
    'Zero adversarial recovered poses without qualifying PnP attempts does not measure a false-positive rate.',
    'No app/browser responsiveness, registration, floor, scale, carrying heading or production qualification.'];
  fs.writeFileSync(path.join(plan.output, 'safe-result.json'), JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ case: plan.case, transactions: summary.transactions, ordinaryPoses: summary.ordinaryPoses,
    recoveredPoses: summary.recoveredPoses, maximumArchiveKeyframes: summary.maximumArchiveKeyframes,
    maximumMutualCandidates: summary.maximumMutualCandidates, actualRecoveryPnPCalls: summary.actualRecoveryPnPCalls }));
} catch (error) {
  fs.writeFileSync(path.join(plan.output, 'private-error.txt'), String(error.stack) + '\n', { mode: 0o600, flag: 'wx' });
  process.exitCode = 1;
} finally {
  consumer.close(); baseline?.close(); binding.close();
  if (child.exitCode === null) child.kill('SIGTERM'); await exit;
  fs.closeSync(output); fs.closeSync(err);
}
