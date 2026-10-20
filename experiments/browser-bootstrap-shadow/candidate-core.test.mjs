// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStreamingMonocularBootstrap } from './candidate-bootstrap.mjs';
import { createStreamingFrameOwner } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/kernel/ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
import { solveTwoView } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/kernel/ordinal-monocular-vo-v2/initializer.mjs';
import { STREAM_CONFIG, scene, packet as originalPacket, withIds } from '../ordinal-monocular-streaming-bootstrap/fixtures.mjs';
// Only the existing declared browser protocol/receipt alias changes; geometry and IDs are unchanged.
function packet(...args) { const f = originalPacket(...args); return { ...f, protocol: 'walkthu-browser-monocular-ordinal/v1',
  receipt: { ...f.receipt, id: 'browser-performance-receipt' } }; }
function stationary(count) { const b = createStreamingMonocularBootstrap(STREAM_CONFIG), s = scene();
  for (let n = 1; n <= count; n++) b.accept(packet(b.modelKey, s.anchor, n)); return { b, s }; }
test('nonplanar parallax recovers actual analytic camera motion up to a unit scale gauge', () => {
  const s = scene(), result = solveTwoView(s.pairs, STREAM_CONFIG.model);
  assert.equal(result.accepted, true, result.reason); assert.ok(result.points.length >= 24);
  assert.equal(result.checks.poseSupportCounts.length, 4);
  for (let i = 0; i < 9; i++) assert.ok(Math.abs(result.currentFromAnchor.R[i] - s.R[i]) < .003);
  const length = Math.hypot(...s.t);
  assert.ok(result.currentFromAnchor.t.reduce((v, x, i) => v + x * s.t[i] / length, 0) > .999);
  for (const p of result.points) { assert.ok(p.positionInAnchorCamera[2] > 0); assert.ok(p.reprojectionPx <= 2); assert.ok(Number.isFinite(p.parallaxDeg)); }
});
for (const [name, options] of [['static', { staticScene: true }], ['pure rotation', { rotationOnly: true }],
  ['planar translation', { planar: true }], ['insufficient parallax', { smallBaseline: true }]]) {
  test(`${name} cannot authorize a translational seed`, () => assert.equal(solveTwoView(scene(options).pairs, STREAM_CONFIG.model).accepted, false));
}
test('spatially collapsed observations cannot create a finite-looking map', () => {
  const pairs = Array.from({ length: 40 }, (_, id) => ({ id, a: [100 + id * 5, 240], b: [110 + id * 5, 240] }));
  assert.equal(solveTwoView(pairs, STREAM_CONFIG.model).accepted, false);
});
test('real motion after the stationary prefix produces one causal current two-view proposal', () => {
  const { b, s } = stationary(80), r = b.accept(packet(b.modelKey, s.current, 81));
  assert.equal(r.phase, 'completed', r.reason); assert.equal(r.acceptedRequests, 81);
  assert.equal(r.proposal.current.requestSequence, 81); assert.equal(r.proposal.current.readOrdinal, 80);
  // Attempt 80 uses floor(63 / 2) in eligible source sequences 18..80, exactly 49.
  assert.equal(r.proposal.anchor.requestSequence, 49); assert.equal(r.proposal.anchor.readOrdinal, 48);
  assert.equal(r.proposal.current.requestId, `${STREAM_CONFIG.ownerEpoch}:request:81`);
  assert.ok(r.proposal.points.length >= 24); assert.equal(r.proposal.accepted, true);
  assert.equal(r.proposal.scale, 'unit-baseline-gauge-not-metres'); assert.equal(r.actualSeedConsumptionVerified, false);
  assert.equal(r.visualMapReady, false); assert.equal(r.retainedFrames, 0);
});
test('request replay cannot reset chronology or recover on the later nominal sequence', () => {
  const { b, s } = stationary(20), r = b.accept(packet(b.modelKey, s.current, 20));
  assert.equal(r.phase, 'failed'); assert.match(r.reason, /request-or-read-order-conflict/);
  assert.equal(b.accept(packet(b.modelKey, s.current, 21)).phase, 'failed'); assert.equal(b.snapshot().acceptedRequests, 20);
});
test('supplied skipped read ordinals and request IDs are retained rather than rebased to zero', () => {
  const o = createStreamingFrameOwner(STREAM_CONFIG), s = scene();
  assert.equal(o.accept(packet(o.modelKey, s.anchor, 1, 10)).readOrdinal, 10);
  const f = packet(o.modelKey, s.anchor, 2, 12); f.skippedReadAttempts = 1; const r = o.accept(f);
  assert.equal(r.readOrdinal, 12); assert.equal(r.requestSequence, 2); assert.equal(r.skippedReadAttempts, 1);
  assert.equal(r.requestId, `${STREAM_CONFIG.ownerEpoch}:request:2`); assert.equal(r.sourceCameraOrdinal, null);
});
test('empty accepted input retires all alive IDs and old IDs cannot return', () => {
  const { b, s } = stationary(1); b.accept(packet(b.modelKey, [], 2)); const r = b.accept(packet(b.modelKey, s.current, 3));
  assert.equal(r.phase, 'failed'); assert.match(r.reason, /streaming-feature-lineage/); assert.equal(r.proposal, null);
});
test('a missing old mint cannot resurrect even with apparently valid new IDs beside it', () => {
  const o = createStreamingFrameOwner(STREAM_CONFIG), s = scene(); o.accept(packet(o.modelKey, s.anchor));
  o.accept(packet(o.modelKey, withIds(s.anchor, 60), 2)); const wrong = withIds(s.anchor, 120); wrong[0].id = 0;
  assert.throws(() => o.accept(packet(o.modelKey, wrong, 3)), /streaming-feature-lineage/);
  assert.throws(() => o.accept(packet(o.modelKey, withIds(s.anchor, 180), 4)), /owner-retired/);
});
test('old anchors with retired IDs are skipped without joining them to unrelated fresh tracks', () => {
  const b = createStreamingMonocularBootstrap(STREAM_CONFIG), s = scene(); b.accept(packet(b.modelKey, s.anchor));
  b.accept(packet(b.modelKey, withIds(s.anchor, 60), 2)); const r = b.accept(packet(b.modelKey, withIds(s.current, 60), 3));
  assert.equal(r.phase, 'completed', r.reason); assert.equal(r.proposal.anchor.requestSequence, 2);
  assert.equal(r.proposal.current.requestSequence, 3); assert.ok(r.proposal.points.every(p => p.id >= 60));
});
test('prefix decisions are identical without future motion or completion affecting earlier outputs', () => {
  const a = createStreamingMonocularBootstrap(STREAM_CONFIG), b = createStreamingMonocularBootstrap(STREAM_CONFIG), s = scene(), left = [], right = [];
  for (let n = 1; n <= 22; n++) left.push(a.accept(packet(a.modelKey, n < 20 ? s.anchor : s.current, n)));
  for (let n = 1; n <= 28; n++) { const r = b.accept(packet(b.modelKey, n < 20 ? s.anchor : s.current, n)); if (n <= 22) right.push(r); }
  assert.deepEqual(left, right);
});
