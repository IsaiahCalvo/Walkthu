// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createStreamingCameraTracker as original } from '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/kernel/ordinal-monocular-streaming-tracking/tracker.mjs';
import { createStreamingCameraTracker as legacy, createStreamingCameraMissRetryTracker as retry } from './tracker.mjs';
import { STREAM_CONFIG, scene, packet, withIds } from '../ordinal-monocular-streaming-bootstrap/fixtures.mjs';
const s = scene(), bad = s.current.map((p, i) => ({ id: p.id, point: [40 + i * 137 % 560, 30 + i * 199 % 410] }));
function frame(t, n, points, ms = n * 50) { const f = packet(t.modelKey, points, n); return { ...f,
  protocol: 'walkthu-browser-monocular-ordinal/v1', receipt: { ...f.receipt, id: 'browser-performance-receipt', beforeMs: ms, afterMs: ms } }; }
function primed(factory = retry) {
  const t = factory(STREAM_CONFIG); t.accept(frame(t, 1, s.anchor));
  assert.equal(t.accept(frame(t, 2, s.current)).phase, 'provisional-seed');
  assert.equal(t.accept(frame(t, 3, s.current)).phase, 'tracking'); return t;
}
test('derivation reverses exactly to the original MIT tracker', () => {
  const d = JSON.parse(readFileSync(new URL('./derivation.json', import.meta.url))), digest = b => createHash('sha256').update(b).digest('hex');
  const originalBody = readFileSync(new URL('../../' + d.source, import.meta.url));
  let body = readFileSync(new URL('./tracker.mjs', import.meta.url), 'utf8'); assert.equal(digest(body), d.derivedSha256);
  for (const [from, to] of [...d.changes].reverse()) { assert.equal(body.split(to).length, 2); body = body.replace(to, from); }
  assert.equal(digest(originalBody), d.sourceSha256); assert.equal(body, originalBody.toString());
});
test('legacy default is exactly unchanged through good, lost and terminal inputs', () => {
  const a = original(STREAM_CONFIG), b = legacy(STREAM_CONFIG);
  for (const [i, points] of [s.anchor, s.current, s.current, bad, s.current].entries()) {
    assert.deepEqual(b.accept(frame(b, i + 1, points)), a.accept(frame(a, i + 1, points)));
  }
});
test('one supported RANSAC miss emits no pose then unchanged geometry can recover on a fresh input', () => {
  const t = primed(), miss = t.accept(frame(t, 4, bad));
  assert.equal(miss.reason, 'pnp-insufficient-ransac-support'); assert.equal(miss.phase, 'retry-waiting');
  assert.equal(miss.pose, null); assert.equal(miss.actualPnPCalls, 2); assert.equal(miss.pendingLandmarks, 0);
  assert.equal(miss.missRetry.additionalAttemptsRemaining, 2);
  const recovered = t.accept(frame(t, 5, s.current)); assert.equal(recovered.phase, 'tracking');
  assert.ok(recovered.pose); assert.equal(recovered.actualPnPCalls, 3); assert.equal(recovered.successfulPnPFrames, 2);
  assert.equal(recovered.pose.effectiveReadOrdinal, 4); assert.equal(recovered.missRetry.active, false);
  assert.equal(recovered.metricScale, null); assert.equal(recovered.physicalUp, null);
});
test('a two-view seed alone cannot open retry on the first ever failed PnP', () => {
  const t = retry(STREAM_CONFIG); t.accept(frame(t, 1, s.anchor));
  assert.equal(t.accept(frame(t, 2, s.current)).phase, 'provisional-seed');
  const lost = t.accept(frame(t, 3, bad));
  assert.equal(lost.phase, 'lost'); assert.equal(lost.reason, 'pnp-insufficient-ransac-support');
  assert.equal(lost.pose, null); assert.equal(lost.missRetry.active, false); assert.equal(lost.actualPnPCalls, 1);
});
test('exactly two additional failed fresh inputs exhaust retry and cannot reopen the owner', () => {
  const t = primed(); const first = t.accept(frame(t, 4, bad)), second = t.accept(frame(t, 5, bad)), last = t.accept(frame(t, 6, bad));
  assert.equal(first.phase, 'retry-waiting'); assert.equal(second.phase, 'retry-waiting');
  assert.equal(second.missRetry.additionalAttemptsRemaining, 1); assert.equal(last.phase, 'lost');
  assert.equal(last.missRetry.additionalAttemptsRemaining, 0); assert.equal(last.actualPnPCalls, 4);
  assert.equal(first.pose, null); assert.equal(second.pose, null); assert.equal(last.pose, null);
  const held = t.accept(frame(t, 7, s.current)); assert.equal(held.phase, 'lost'); assert.equal(held.actualPnPCalls, 4); assert.equal(held.pose, null);
});
test('receipt deadline uses last successful pose, permits exactly1000ms and expires before a later solve', () => {
  const expired = primed(); expired.accept(frame(expired, 4, bad)); const last = expired.accept(frame(expired, 5, s.current, 1151));
  assert.equal(last.phase, 'lost'); assert.equal(last.reason, 'streaming-pnp-miss-retry-expired'); assert.equal(last.actualPnPCalls, 2); assert.equal(last.pose, null);
  const boundary = primed(); boundary.accept(frame(boundary, 4, bad)); const good = boundary.accept(frame(boundary, 5, s.current, 1150));
  assert.equal(good.phase, 'tracking'); assert.ok(good.pose);
});
test('fresh IDs cannot replace old-map associations through the retry policy', () => {
  const t = primed(); t.accept(frame(t, 4, bad)); const lost = t.accept(frame(t, 5, withIds(s.current, 60)));
  assert.equal(lost.phase, 'lost'); assert.equal(lost.reason, 'pnp-insufficient-map-matches'); assert.equal(lost.counts.mappedMatches, 0); assert.equal(lost.pose, null);
  const held = t.accept(frame(t, 6, s.current)); assert.equal(held.phase, 'lost'); assert.equal(held.pose, null);
});
test('clock rollback remains fatal before any retry PnP invocation', () => {
  const t = primed(); t.accept(frame(t, 4, bad)); const failed = t.accept(frame(t, 5, s.current, 199));
  assert.equal(failed.phase, 'failed'); assert.equal(failed.actualPnPCalls, 2); assert.equal(failed.pose, null);
});
