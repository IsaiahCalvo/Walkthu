/** MIT. Same-start frontend comparison; software features only, no geometry or pose. */
import { readFileSync, openSync, writeSync, fsyncSync, closeSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { normalizeLocalPort, samePixelSource, COUNTS } from './comparison.mjs';
import { createPartial80OrdinalInput } from './geometry-binding.mjs';
import { normalizeCausalSourceJSON } from '/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/normalize.mjs';
const sha = body => createHash('sha256').update(body).digest('hex');
const [planPath, expected, out] = process.argv.slice(2), raw = readFileSync(planPath);
if (sha(raw) !== expected) throw Error('exact-plan');
const plan = JSON.parse(raw);
if (plan.schema !== 'walkthu-partial80-pipeline-first201/v1' || plan.frames.length !== 201 || JSON.stringify(plan.counts) !== JSON.stringify(COUNTS) || !Array.isArray(plan.cases) || JSON.stringify(plan.cases.map(c => [c.name,c.count])) !== JSON.stringify(Object.entries(COUNTS))) throw Error('fixed305-plan');
const { Partial80VisualFeatureTracker, PARTIAL_FEATURE_POLICY } = await import(pathToFileURL(plan.tracker_path));
if (JSON.stringify(PARTIAL_FEATURE_POLICY) !== JSON.stringify(plan.processingDeclaration)) throw Error('processing-declaration');
const { Partial80FeatureObservationAdapter } = await import(pathToFileURL(plan.observation_adapter_path));
const { createLocalFeaturePort } = await import(pathToFileURL(plan.local_port_path));
const { diagnosticAdapter } = await import(pathToFileURL(plan.diagnostic_adapter_path));
const { createStreamingCameraTracker } = await import(pathToFileURL(plan.public_backend_path));
const nominalPrefix = [], summaries = [];
let totalBytes = 0;
function durable(fd, value) {
  const body = Buffer.from(JSON.stringify(value) + '\n');
  totalBytes += body.length;
  if (body.length > 65536 || totalBytes > 24 * 1024 * 1024) throw Error('journal-output-cap');
  for (let offset = 0; offset < body.length;) { const n = writeSync(fd, body, offset, body.length - offset); if (n <= 0) throw Error('write-progress'); offset += n; }
  fsyncSync(fd);
}
for (const [kind, count] of Object.entries(COUNTS)) {
  const oldRows = readFileSync(plan.baselines[kind].path, 'utf8').trimEnd().split('\n');
  if (oldRows.length !== plan.baselines[kind].rows) throw Error('sealed-baseline-count');
  const epoch = 'public-room1-partial80-320-first201-' + kind, imageFrameId = epoch + ':virtual-pinhole-320x240';
  const binding = createPartial80OrdinalInput(plan, kind), geometry = createStreamingCameraTracker(binding.options);
  let poses=0,firstPose=null;const phases={},geometryReasons={};
  const tracker = new Partial80VisualFeatureTracker({ futurePoolTarget: 80 }); let received = null, diagnostic = null;
  const port = createLocalFeaturePort({ epoch, ObservationAdapter: diagnosticAdapter(Partial80FeatureObservationAdapter, value => { diagnostic = value; }), onFeatures: value => { received = value; } });
  const fd = openSync(out + '/' + kind + '.jsonl', 'wx');
  let accepted = 0, baselinePixelEqual = 0, firstDivergence = null, divergentFrames = 0, firstUnobserved = null, firstConsistentLoss = null, added = 0, qualifiedNew = 0, qualifiedContinued = 0, support24 = 0, prefixEqual = 0;
  const states = {}, inputReasons = {}, selected = [];
  const err = openSync(out + '/' + kind + '.producer.stderr', 'wx');
  const child = spawn(plan.python, ['-B', plan.producer_path, planPath, expected, kind], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', TMPDIR: out, OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1', MKL_NUM_THREADS: '1' } });
  let buffer = Buffer.alloc(0), done = false, failure = null, stderrBytes = 0;
  const wakeups = [], wake = () => { for (const callback of wakeups.splice(0)) callback(); };
  child.stdout.on('data', chunk => { buffer = Buffer.concat([buffer, chunk]); if (buffer.length > 311300) { failure = Error('packet-cap'); child.kill('SIGTERM'); } wake(); });
  child.stderr.on('data', chunk => { try { stderrBytes += chunk.length; if (stderrBytes <= 16384) writeSync(err, chunk); else throw Error('stderr-cap'); } catch (error) { failure = error; child.kill('SIGTERM'); wake(); } });
  child.on('error', error => { failure = error; done = true; wake(); }); child.stdout.on('end', () => { done = true; wake(); });
  const exit = new Promise(resolve => child.on('close', (code, signal) => resolve({ code, signal })));
  const interrupt = () => { failure = Error('driver-interrupted'); child.kill('SIGTERM'); wake(); };
  process.once('SIGTERM', interrupt); process.once('SIGINT', interrupt);
  child.stdin.on('error', error => { failure = error; child.kill('SIGTERM'); wake(); });
  const read = async n => { if(failure)throw failure;while (buffer.length < n) { if (failure) throw failure; if (done) throw Error('partial-packet'); await new Promise(resolve => wakeups.push(resolve)); } const result = buffer.subarray(0, n); buffer = buffer.subarray(n); return result; };
  try {
    for (let i = 0; i < count; i++) {
      const size = (await read(4)).readUInt32LE(); if (size < 1 || size > 4096) throw Error('header-cap');
      const h = JSON.parse((await read(size)).toString('utf8')), pixels = await read(307200), frame = plan.frames[i];
      const source = kind === 'frozen' ? plan.frames[0] : frame;
      if (h.case !== kind || h.readOrdinal !== i || h.sourceIndex !== i || h.sourceNs !== frame.sourceNs || h.width !== 320 || h.height !== 240 || h.pixelTransformId !== plan.pixel_transform_id || h.processingSha256 !== plan.processing_sha256 || sha(pixels) !== h.pixelsSha256 || h.providedCalibrationSha256 !== plan.calibration.sha256 || h.sourceImageSha256 !== source.sha256 || JSON.stringify(h.K) !== JSON.stringify(plan.virtual_K)) throw Error('source-pixel-current-join');
      const baselineKind = kind === 'prefix' ? 'prefix' : kind, baseline = JSON.parse(oldRows[i]);
      if (!samePixelSource(h, baseline.providedSource, plan.processing_sha256, plan.baseline_processing_sha256)) throw Error('sealed-pixel-source-parity');
      baselinePixelEqual++;
      const feature = tracker.accept({ width: 320, height: 240, stride: 1280, format: 'rgba8', data: new Uint8Array(pixels), frameId: imageFrameId, epoch, imageTransformId: plan.pixel_transform_id, callbackFrameId: `${epoch}:read-attempt-${i}`, callbackSequence: i, nativeFrameId: null, captureClock: null, presentationClock: null, mediaClock: null, receiptClock: { id: 'expo-js-performance', epoch, value: h.receiptAfterMs, unit: 'ms', semantics: 'receipt-only', acquisitionQualified: false } });
      received = null; diagnostic = null;
      if (!port.deliver(feature, { readOrdinal: i, imageFrameId, pixelTransformId: plan.pixel_transform_id, width: 320, height: 240, beforeMs: h.receiptBeforeMs, afterMs: h.receiptAfterMs }) || !received || !diagnostic || diagnostic.status !== 'observed' || diagnostic.inputReadAttempt !== i) throw Error('actual-port-and-diagnostic-delivery');
      const normalized = normalizeLocalPort(received, epoch), oldNormalized = normalizeLocalPort(baseline.localPort, 'public-room1-streaming320-long601-' + baselineKind);
      const coordinatePayload = encoded => {const {protocol,policy,quality,...payload}=JSON.parse(encoded);return JSON.stringify(payload);};
      const same = coordinatePayload(normalized) === coordinatePayload(oldNormalized);
      if (!same) { if (firstDivergence === null) firstDivergence = i; divergentFrames++; }
      const replenishment = { ...tracker.lastReplenishment, futurePool: tracker.previous?.points.length ?? 0 };
      const input=binding.accept(h,received), output=geometry.accept(input);
      phases[output.phase]=(phases[output.phase]??0)+1;geometryReasons[output.reason]=(geometryReasons[output.reason]??0)+1;
      if(output.pose!==null){poses++;if(firstPose===null)firstPose=i;}
      const prefixComparable = normalizeCausalSourceJSON({ input, output, localPort: received, diagnostic, replenishment }, binding);
      if (kind === 'nominal' && i < 101) nominalPrefix.push(prefixComparable);
      if (kind === 'prefix') { if (prefixComparable !== nominalPrefix[i]) throw Error('fresh-prefix-not-causal'); prefixEqual++; }
      if (i > 0 && !['tracked','partial'].includes(diagnostic.inputState) && firstUnobserved === null) firstUnobserved = i;
      if (diagnostic.inputReason === 'insufficient-consistent-tracks' && firstConsistentLoss === null) firstConsistentLoss = i;
      added += replenishment.added; qualifiedNew += diagnostic.lineage.new; qualifiedContinued += diagnostic.lineage.continued;
      if (received.features.length >= 24) support24++;
      if ([0, 1, 2, 197, 198, 199, 200].includes(i)) selected.push({ readOrdinal: i, diagnostic, replenishment, baselineState: baseline.localPort.state, baselineFeatures: baseline.localPort.features.length, sameCanonicalFeaturePayload: same, phase:output.phase, geometryReason:output.reason, poseAvailable:output.pose!==null });
      durable(fd, { readOrdinal: i, providedSource: h, localPort: received, diagnostic, replenishment, sameCanonicalFeaturePayload: same, sealedPixelSourceParity: true, input, output });
      states[diagnostic.inputState] = (states[diagnostic.inputState] ?? 0) + 1; inputReasons[diagnostic.inputReason] = (inputReasons[diagnostic.inputReason] ?? 0) + 1;
      accepted++; child.stdin.write('A');
    }
    child.stdin.end(); const terminal = await exit; if (terminal.code !== 0 || terminal.signal !== null || failure || buffer.length || stderrBytes !== 0) throw Error('producer-terminal-failure');
    if (kind === 'empty' && (states.unknown !== 1 || qualifiedNew || qualifiedContinued)) throw Error('empty-false-observation');
    if (kind === 'frozen' && (states.seeded !== 1 || states.unknown !== 1 || qualifiedNew || qualifiedContinued || inputReasons['repeated-pixels-capture-freshness-unknown'] !== 1)) throw Error('frozen-false-observation');
    if(['empty','frozen'].includes(kind)&&poses!==0)throw Error('negative-produced-pose');
    const snapshot=geometry.snapshot(),counters=Object.fromEntries(['phase','reason','receivedCalls','acceptedRequests','actualPnPCalls','successfulPnPFrames','landmarks','pendingLandmarks','insertedLandmarks','prunedAbsentLandmarks'].map(key=>[key,snapshot[key]]));
    summaries.push({ case: kind, poses, firstPose, phases, geometryReasons, counters, transactions: accepted, baselinePixelEqual, states, inputReasons, firstDivergence, divergentFrames, firstUnobserved, firstConsistentLoss, addedForFutureFlow: added, qualifiedNew, qualifiedContinued, framesWith24PixelFeatures: support24, freshPrefixEqual: prefixEqual, selected, producer: terminal, stderrBytes });
  } finally {
    // Reap the owned producer before any downstream close can fail.
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    try { await exit; }
    finally {
      process.removeListener('SIGTERM', interrupt); process.removeListener('SIGINT', interrupt);
      try { port.close(); tracker.reset(); geometry.close(); binding.close(); }
      finally { try { closeSync(fd); } finally { closeSync(err); } }
    }
  }
}
const fd = openSync(out + '/summary.json', 'wx');
try { durable(fd, { schema: 'walkthu-partial80-pipeline-first201-result/v1', status: 'worker-complete-not-whole-proof', transactions: summaries.reduce((n, c) => n + c.transactions, 0), processingDeclaration: plan.processingDeclaration, processingSha256: plan.processing_sha256, cases: summaries, geometryExecuted: true, poseAvailability: 'actual-unchanged-streaming-backend-output', sourceIndices: 'FIRST0..200-with-fresh101-prefix', journalBytes: totalBytes }); } finally { closeSync(fd); }
