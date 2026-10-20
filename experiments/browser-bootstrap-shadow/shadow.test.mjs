// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { analyzeLedger } from './shadow.mjs';
import { createBrowserGaugeRuntime, BROWSER_GAUGE_PROTOCOL } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/runtime.mjs';
import { BROWSER_KERNEL_SHA256 } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/processing-id.mjs';
const { encodeMessage } = createRequire(import.meta.url)('../../docs/research/browser-gauge-actual-viewer/harness-v10/input-ledger.cjs');
const owner = { ownerId: 'authored', walkthroughId: 'shadow-test', sessionId: 's', ownerEpoch: 'owner-1' };
const source = { protocol: 'walkthu-browser-camera-source/v1', epoch: 'browser-e', frameId: 'browser-image', imageTransformId: 'authored-grid',
  featureStreamId: 'browser-features', width: 320, height: 240, sourceWidth: 320, sourceHeight: 240,
  pixelTransform: { scale: 1, translateX: 0, translateY: 0, convention: 'source-video-pixels-to-output-pixels', padding: 'transparent-letterbox' },
  receiptClockId: 'browser-performance-receipt', receiptClockDomain: 'dom-performance', ordinalOrigin: 'browser-callback-sequence-minus-one' };
const model = { protocol: 'walkthu-declared-ordinal-camera-model/v1', id: 'authored-shadow-test', width: 320, height: 240,
  K: [320, 0, 159.5, 0, 320, 119.5, 0, 0, 1], axes: 'software-image-x-right-y-down-z-forward',
  intrinsicsProvenance: 'explicit-developer-intrinsics-not-measured', distortion: 'declared-zero-unmeasured', physicalCameraAxes: 'unknown' };
// Same analytic nonplanar projection as the existing browser runtime controls.
function points(translated = false, offset = 0) {
  const angle = translated ? .035 : 0, c = Math.cos(angle), s = Math.sin(angle), output = [];
  for (let row = 0; row < 6; row++) for (let col = 0; col < 10; col++) {
    const X = (col - 4.5) * .3, Y = (row - 2.5) * .3, Z = 5 + ((col * 7 + row * 3) % 11) * .32;
    const x = c * X + s * Z + (translated ? .7 : 0), y = Y + (translated ? .04 : 0), z = -s * X + c * Z + (translated ? .03 : 0);
    output.push({ featureId: offset + 1 + row * 10 + col, x: 320 * x / z + 159.5, y: 320 * y / z + 119.5 });
  }
  return output;
}
function frame(n, observations = [], state = observations.length ? 'observed' : 'seeded') {
  const receiptClock = { id: source.receiptClockId, epoch: source.epoch, value: n * 50 + 1, unit: 'ms', domain: 'dom-performance',
    semantics: 'receipt-only', acquisitionQualified: false };
  const f = { ...source, stride: 1280, format: 'rgba8', nativeFrameId: null, intrinsics: null, extrinsics: null,
    callbackSequence: n + 1, receiptClock, presentationClock: null, mediaClock: null, captureClock: null };
  return { frame: f, observations: { protocol: 'visual-feature-observations-v1', streamId: source.featureStreamId, state,
    coordinateUnit: 'pixels', acquisitionQualification: 'unknown', metricPose: null, walkingHeadingRad: null, provenance: { ...f }, observations } };
}
function fixture() {
  const runtime = createBrowserGaugeRuntime(), entries = [], rows = [];
  function append(op, body, reply = true) {
    const message = { protocol: BROWSER_GAUGE_PROTOCOL, id: String(entries.length + 1), owner, op,
      processingImplementationSha256: BROWSER_KERNEL_SHA256, ...body };
    entries.push({ sequence: entries.length + 1, worker: 0, callArguments: encodeMessage([message]), postOutcome: { state: 'returned' } });
    rows.push({ direction: 'request', worker: 0, id: message.id, owner, op, source: message.source ?? null,
      frame: message.frame ?? null, featureCount: message.observations?.observations.length ?? null,
      featureState: message.observations?.state ?? null, authoredPhase: 'control' });
    if (reply) rows.push({ ...runtime.accept(message), direction: 'response', worker: 0 });
  }
  append('init', { source, model }); append('frame', frame(0)); append('frame', frame(1, points()));
  append('frame', frame(2, points(true))); append('frame', frame(3));
  append('frame', frame(4, points(true, 60))); append('frame', frame(5, [], 'unknown'));
  return { append, get() { return { ledger: { schema: 'walkthu-authored-worker-input-ledger/v1', scope: 'authored-cloud-Canvas-only-never-customer-or-phone-traces',
    summary: { complete: true, sealed: true, failures: [], attemptedMessages: entries.length, capturedMessages: entries.length, normalPostReturns: entries.length, postThrows: 0 },
    boundary: { cleanupTailQualified: true, activeGaugeWorkersAtSeal: 0 }, entries }, trace: { rows, overflow: false, violations: [] } }; } };
}
const baseline = fixture().get();
test('real seed, postseed absence, genuine fresh-ID loss and new-map UNKNOWN preserve exact shadow scope', async () => {
  const result = await analyzeLedger(baseline.ledger, baseline.trace);
  assert.equal(result.totals.maps, 2); assert.equal(result.totals.preSeedInputs, 4);
  assert.equal(result.totals.seedParity, 1); assert.equal(result.totals.waitingParity, 3);
  assert.equal(result.totals.unknownPreSeedInputs, 1); assert.equal(result.totals.postSeedAbsencesExcluded, 1);
  assert.equal(result.totals.postSeedInputsExcluded, 1); assert.equal(result.totals.solverAttempts, 1);
});
test('wrong numerical sequence and wrong recorded waiting reason refuse parity', async () => {
  const sequence = structuredClone(baseline), reason = structuredClone(baseline);
  sequence.trace.rows.find(row => row.direction === 'response' && row.diagnostics).diagnostics.numerical.requestSequence++;
  reason.trace.rows.find(row => row.direction === 'response' && row.tracking?.phase === 'waiting').reason = 'wrong';
  await assert.rejects(analyzeLedger(sequence.ledger, sequence.trace), /numerical-join/);
  await assert.rejects(analyzeLedger(reason.ledger, reason.trace), /waiting-parity/);
});
test('duplicate trace joins and incomplete ledger are rejected', async () => {
  const duplicate = structuredClone(baseline), incomplete = structuredClone(baseline);
  duplicate.trace.rows.push(duplicate.trace.rows[0]); incomplete.ledger.summary.complete = false;
  await assert.rejects(analyzeLedger(duplicate.ledger, duplicate.trace), /duplicate-trace-join/);
  await assert.rejects(analyzeLedger(incomplete.ledger, incomplete.trace), /ledger-incomplete/);
});
test('an unanswered terminal post remains unknown and is excluded from numerical work', async () => {
  const f = fixture(); f.append('frame', frame(6), false); const { ledger, trace } = f.get();
  const result = await analyzeLedger(ledger, trace);
  assert.equal(result.totals.unansweredTailPosts, 1); assert.equal(result.totals.preSeedInputs, 4);
  assert.equal(result.totals.solverAttempts, 1);
});
