/** MIT. Feed every sealed causal feature read into the unchanged actual numerical owner. */
import { readFileSync, openSync, writeSync, fsyncSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createPartialOrdinalInput } from '../ordinal-monocular-partial-replay/geometry-binding.mjs';
import { normalizeCausalSourceJSON } from '/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/normalize.mjs';
const sha = body => createHash('sha256').update(body).digest('hex');
const [planPath, expected, out] = process.argv.slice(2), raw = readFileSync(planPath);
if (sha(raw) !== expected) throw Error('exact-geometry-plan');
const plan = JSON.parse(raw);
if (plan.schema !== 'walkthu-low-support12-sealed305/v1' || plan.frames.length !== 201) throw Error('fixed305-geometry-plan');
const { createStreamingCameraTracker } = await import(pathToFileURL(plan.public_backend_path));
const nominalPrefix = [], summaries = []; let bytes = 0;
function write(fd, value) {
  const body = Buffer.from(JSON.stringify(value) + '\n'); bytes += body.length;
  if (body.length > 65536 || bytes > 24 * 1024 * 1024) throw Error('geometry-journal-cap');
  for (let offset = 0; offset < body.length;) { const n = writeSync(fd, body, offset, body.length - offset); if (n <= 0) throw Error('geometry-write-progress'); offset += n; }
  fsyncSync(fd);
}
for (const c of plan.cases) {
  const sealed = plan.journals[c.name], body = readFileSync(sealed.path);
  if (body.length !== sealed.bytes || sha(body) !== sealed.sha256) throw Error('sealed-actual-frontend305-journal');
  const rows = body.toString('utf8').trimEnd().split('\n'); if (rows.length !== c.count) throw Error('sealed-journal-count');
  const binding = createPartialOrdinalInput(plan, c.name), tracker = createStreamingCameraTracker(binding.options);
  const fd = openSync(out + '/' + c.name + '.geometry.jsonl', 'wx');
  const phases = {}, reasons = {}, selected = []; let poses = 0, firstPose = null, consumed = 0, prefixEqual = 0, belowCanonicalPoses = 0, unchangedBaselinePrefix = 0;
  try {
    for (let i = 0; i < c.count; i++) {
      const row = JSON.parse(rows[i]);
      if (row.readOrdinal !== i || row.providedSource.readOrdinal !== i || row.sealedPixelSourceParity !== true) throw Error('sealed-frontend-ordinal');
      const input = binding.accept(row.providedSource, row.localPort);
      if(JSON.stringify(input)!==JSON.stringify(row.input))throw Error('exact-sealed-source-input-parity');
      const output = tracker.accept(input);
      if(c.name==='nominal'&&i<175){
        const {fixedMapSupportExperiment,supportObservation,...candidate}=output;
        if(candidate.protocol!=='walkthu-causal-camera-map/experimental-support12-v1'||row.output.protocol!=='walkthu-causal-streaming-camera-map/v1')throw Error('independent-held-output-protocol');
        candidate.protocol='walkthu-causal-streaming-camera-map/v1';
        if(candidate.pose!==null){if(candidate.pose.protocol!=='walkthu-conditional-camera-pose/experimental-support12-v1')throw Error('independent-held-pose-protocol');candidate.pose={...candidate.pose,protocol:'walkthu-conditional-streaming-camera-pose/v1'};}
        if(JSON.stringify(candidate)!==JSON.stringify(row.output))throw Error('predeclared-support-unaffected-prefix-output-equality');
        unchangedBaselinePrefix++;
      }
      if(output.pose!==null&&output.supportObservation?.belowCanonicalSupportCount)belowCanonicalPoses++;
      const next = { input, output, providedSource: row.providedSource, localPort: row.localPort, diagnostic: row.diagnostic, replenishment: row.replenishment };
      const comparable = sha(normalizeCausalSourceJSON({ ...next, providedSource: { ...row.providedSource, case: 'held-causal-prefix' } }, binding));
      if (c.name === 'nominal' && i < 101) nominalPrefix.push(comparable);
      if (c.name === 'prefix') { if (nominalPrefix[i] !== comparable) throw Error('geometry-fresh-prefix-not-causal'); prefixEqual++; }
      phases[output.phase] = (phases[output.phase] ?? 0) + 1; reasons[output.reason] = (reasons[output.reason] ?? 0) + 1;
      if (output.pose !== null) { poses++; if (firstPose === null) firstPose = i; }
      if ([0, 1, 2, 156, 157, 158, 159, 160, 197, 198, 199, 200].includes(i)) selected.push({ readOrdinal: i, phase: output.phase, reason: output.reason, poseAvailable: output.pose !== null, featureCount: row.localPort.features.length, support:output.supportObservation, counts:output.counts??null, mapMaintenance:output.mapMaintenance??null, sourceState: row.localPort.state, frontendReason: row.diagnostic.inputReason });
      write(fd, next); consumed++;
    }
    if (['empty', 'frozen'].includes(c.name) && poses !== 0) throw Error('negative-produced-pose');
    const snapshot = tracker.snapshot();
    const counters = Object.fromEntries(['phase','reason','receivedCalls','acceptedRequests','actualPnPCalls','successfulPnPFrames','landmarks','pendingLandmarks','insertedLandmarks','prunedAbsentLandmarks'].map(key => [key, snapshot[key]]));
    summaries.push({ case: c.name, transactions: consumed, poses, firstPose, belowCanonicalPoses, unchangedBaselinePrefix, sourceInputParity:consumed, phases, reasons, freshPrefixEqual: prefixEqual, selected, counters, bindingTransactions: binding.snapshot().transactions });
  } finally { tracker.close(); binding.close(); closeSync(fd); }
}
const fd = openSync(out + '/summary.json', 'wx');
try { write(fd, { schema: 'walkthu-low-support12-sealed305-result/v1', status: 'worker-complete-not-whole-proof', transactions: summaries.reduce((n, c) => n + c.transactions, 0), geometryExecuted: true, imageDecodeExecuted: false, cases: summaries, journalBytes: bytes }); } finally { closeSync(fd); }
