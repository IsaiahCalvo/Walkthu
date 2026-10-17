/** MIT. Same-start frontend comparison; software features only, no geometry or pose. */
import { readFileSync, openSync, writeSync, fsyncSync, closeSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { normalizeLocalPort, samePixelSource, COUNTS } from './comparison.mjs';
const sha = body => createHash('sha256').update(body).digest('hex');
const [planPath, expected, out] = process.argv.slice(2), raw = readFileSync(planPath);
if (sha(raw) !== expected) throw Error('exact-plan');
const plan = JSON.parse(raw);
if (plan.schema !== 'walkthu-continuous-frontend-first201/v1' || plan.frames.length !== 201 || JSON.stringify(plan.counts) !== JSON.stringify(COUNTS)) throw Error('fixed305-plan');
const { ContinuousVisualFeatureTracker, CONTINUOUS_FEATURE_PROCESSING } = await import(pathToFileURL(plan.tracker_path));
if (JSON.stringify(CONTINUOUS_FEATURE_PROCESSING) !== JSON.stringify(plan.processingDeclaration)) throw Error('processing-declaration');
const { FeatureObservationAdapter } = await import(pathToFileURL(plan.observation_adapter_path));
const { createLocalFeaturePort } = await import(pathToFileURL(plan.local_port_path));
const { diagnosticAdapter } = await import(pathToFileURL(plan.diagnostic_adapter_path));
const nominalPrefix = [], summaries = [];
let totalBytes = 0;
function durable(fd, value) {
  const body = Buffer.from(JSON.stringify(value) + '\n');
  totalBytes += body.length;
  if (body.length > 32768 || totalBytes > 12 * 1024 * 1024) throw Error('journal-output-cap');
  for (let offset = 0; offset < body.length;) { const n = writeSync(fd, body, offset, body.length - offset); if (n <= 0) throw Error('write-progress'); offset += n; }
  fsyncSync(fd);
}
for (const [kind, count] of Object.entries(COUNTS)) {
  const oldRows = readFileSync(plan.baselines[kind].path, 'utf8').trimEnd().split('\n');
  if (oldRows.length !== plan.baselines[kind].rows) throw Error('sealed-baseline-count');
  const child = spawn(plan.python, ['-B', plan.producer_path, planPath, expected, kind], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', TMPDIR: out, OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1', MKL_NUM_THREADS: '1' } });
  let buffer = Buffer.alloc(0), done = false, failure = null, stderrBytes = 0;
  const wakeups = [], wake = () => { for (const callback of wakeups.splice(0)) callback(); };
  const err = openSync(out + '/' + kind + '.producer.stderr', 'wx');
  child.stdout.on('data', chunk => { buffer = Buffer.concat([buffer, chunk]); if (buffer.length > 311300) { failure = Error('packet-cap'); child.kill('SIGTERM'); } wake(); });
  child.stderr.on('data', chunk => { stderrBytes += chunk.length; if (stderrBytes <= 16384) writeSync(err, chunk); else { failure = Error('stderr-cap'); child.kill('SIGTERM'); } });
  child.on('error', error => { failure = error; done = true; wake(); }); child.stdout.on('end', () => { done = true; wake(); });
  const exit = new Promise(resolve => child.on('close', (code, signal) => resolve({ code, signal })));
  const read = async n => { while (buffer.length < n) { if (failure) throw failure; if (done) throw Error('partial-packet'); await new Promise(resolve => wakeups.push(resolve)); } const result = buffer.subarray(0, n); buffer = buffer.subarray(n); return result; };
  const epoch = 'public-room1-continuous320-first201-' + kind, imageFrameId = epoch + ':virtual-pinhole-320x240';
  const tracker = new ContinuousVisualFeatureTracker(); let received = null, diagnostic = null;
  const port = createLocalFeaturePort({ epoch, ObservationAdapter: diagnosticAdapter(FeatureObservationAdapter, value => { diagnostic = value; }), onFeatures: value => { received = value; } });
  const fd = openSync(out + '/' + kind + '.jsonl', 'wx');
  let accepted = 0, baselinePixelEqual = 0, firstDivergence = null, divergentFrames = 0, firstUnobserved = null, firstConsistentLoss = null, added = 0, qualifiedNew = 0, qualifiedContinued = 0, support24 = 0, prefixEqual = 0;
  const states = {}, inputReasons = {}, selected = [];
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
      const same = normalized === oldNormalized;
      if (!same) { if (firstDivergence === null) firstDivergence = i; divergentFrames++; }
      const replenishment = { ...tracker.lastReplenishment, futurePool: tracker.previous?.points.length ?? 0 };
      const prefixComparable = JSON.stringify({ localPort: JSON.parse(normalized), diagnostic, replenishment });
      if (kind === 'nominal' && i < 101) nominalPrefix.push(prefixComparable);
      if (kind === 'prefix') { if (prefixComparable !== nominalPrefix[i]) throw Error('fresh-prefix-not-causal'); prefixEqual++; }
      if (i > 0 && diagnostic.inputState !== 'tracked' && firstUnobserved === null) firstUnobserved = i;
      if (diagnostic.inputReason === 'insufficient-consistent-tracks' && firstConsistentLoss === null) firstConsistentLoss = i;
      added += replenishment.added; qualifiedNew += diagnostic.lineage.new; qualifiedContinued += diagnostic.lineage.continued;
      if (received.features.length >= 24) support24++;
      if ([0, 1, 2, 197, 198, 199, 200].includes(i)) selected.push({ readOrdinal: i, diagnostic, replenishment, baselineState: baseline.localPort.state, baselineFeatures: baseline.localPort.features.length, sameCanonicalLocalPort: same });
      durable(fd, { readOrdinal: i, providedSource: h, localPort: received, diagnostic, replenishment, sameCanonicalLocalPort: same, sealedPixelSourceParity: true });
      states[diagnostic.inputState] = (states[diagnostic.inputState] ?? 0) + 1; inputReasons[diagnostic.inputReason] = (inputReasons[diagnostic.inputReason] ?? 0) + 1;
      accepted++; child.stdin.write('A');
    }
    child.stdin.end(); const terminal = await exit; if (terminal.code !== 0 || terminal.signal !== null || failure || buffer.length || stderrBytes !== 0) throw Error('producer-terminal-failure');
    if (kind === 'empty' && (states.unknown !== 1 || qualifiedNew || qualifiedContinued)) throw Error('empty-false-observation');
    if (kind === 'frozen' && (states.seeded !== 1 || states.unknown !== 1 || qualifiedNew || qualifiedContinued || inputReasons['repeated-pixels-capture-freshness-unknown'] !== 1)) throw Error('frozen-false-observation');
    summaries.push({ case: kind, transactions: accepted, baselinePixelEqual, states, inputReasons, firstDivergence, divergentFrames, firstUnobserved, firstConsistentLoss, addedForFutureFlow: added, qualifiedNew, qualifiedContinued, framesWith24PixelFeatures: support24, freshPrefixEqual: prefixEqual, selected, producer: terminal, stderrBytes });
  } finally { port.close(); tracker.reset(); closeSync(fd); if (child.exitCode === null) child.kill('SIGTERM'); await exit; closeSync(err); }
}
const fd = openSync(out + '/summary.json', 'wx');
try { durable(fd, { schema: 'walkthu-continuous-frontend-first201-result/v1', status: 'worker-complete-not-whole-proof', transactions: summaries.reduce((n, c) => n + c.transactions, 0), processingDeclaration: plan.processingDeclaration, processingSha256: plan.processing_sha256, cases: summaries, geometryExecuted: false, poseAvailability: 'unknown-not-executed', sourceIndices: 'FIRST0..200-with-fresh101-prefix', journalBytes: totalBytes }); } finally { closeSync(fd); }
