// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { createMissRetryPlanTrackingSession } from './session.mjs';
import { STREAM_CONFIG, packet, scene } from '../ordinal-monocular-streaming-bootstrap/fixtures.mjs';

const s = scene();
const bad = s.current.map((p, i) => ({ id: p.id, point: [40 + i * 137 % 560, 30 + i * 199 % 410] }));
const page = { documentId: 'authored', assetId: 'sheet', pageIndex: 0,
  width: 1000, height: 1000, xPct: .5, yPct: .5 };
const read = (owner, points, sequence) => owner.accept(packet(owner.modelKey, points, sequence));
const confirm = (owner, confirmation, id) => owner.confirmHere({ confirmation, fixEventId: id, page });
function started() {
  const owner = createMissRetryPlanTrackingSession(STREAM_CONFIG);
  owner.setPhysicalLevel('explicit-L1');
  read(owner, s.anchor, 1);
  assert.equal(read(owner, s.current, 2).tracking.phase, 'provisional-seed');
  const current = read(owner, s.current, 3);
  assert.equal(current.tracking.phase, 'tracking');
  assert.equal(confirm(owner, current.confirmation, 'first-fix').anchorCount, 1);
  return owner;
}

test('a retry gap withdraws the current ticket and projection while retaining only private map/fixes', () => {
  const owner = started();
  const prior = read(owner, s.current, 4);
  assert.ok(prior.confirmation);
  const gap = read(owner, bad, 5);
  assert.equal(gap.tracking.phase, 'retry-waiting');
  assert.equal(gap.tracking.pose, null);
  assert.equal(gap.confirmation, null);
  assert.equal(gap.projection, null);
  assert.equal(gap.anchorCount, 1);
  assert.equal(confirm(owner, prior.confirmation, 'stale-fix').actionReason, 'stale-or-foreign-fix-ticket');
  assert.equal(confirm(owner, gap.confirmation, 'gap-fix').actionStatus, 'unknown');
  assert.equal(owner.snapshot().point, null);
  const recovered = read(owner, s.current, 6);
  assert.equal(recovered.tracking.phase, 'tracking');
  assert.ok(recovered.tracking.pose);
  assert.ok(recovered.confirmation);
  assert.notEqual(recovered.confirmation, prior.confirmation);
  assert.equal(recovered.tracking.pose.effectiveReadOrdinal, 5);
  assert.equal(recovered.anchorCount, 1);
  assert.equal(recovered.hardwareQualified, false);
  assert.equal(recovered.metricScale, null);
});

test('exhausting the two extra attempts clears fixes and cannot revive an old ticket', () => {
  const owner = started();
  const prior = read(owner, s.current, 4);
  assert.equal(read(owner, bad, 5).tracking.phase, 'retry-waiting');
  assert.equal(read(owner, bad, 6).tracking.phase, 'retry-waiting');
  const lost = read(owner, bad, 7);
  assert.equal(lost.tracking.phase, 'lost');
  assert.equal(lost.confirmation, null);
  assert.equal(lost.projection, null);
  assert.equal(lost.anchorCount, 0);
  assert.equal(lost.registrationStatus, 'unknown');
  assert.equal(confirm(owner, prior.confirmation, 'late-fix').actionStatus, 'unknown');
  assert.equal(read(owner, s.current, 8).tracking.phase, 'lost');
});

test('a physical-level correction during a gap clears previous fixes before any fresh pose', () => {
  const owner = started();
  const prior = read(owner, s.current, 4);
  read(owner, bad, 5);
  const changed = owner.setPhysicalLevel('explicit-L2');
  assert.equal(changed.anchorCount, 0);
  assert.equal(changed.registrationStatus, 'unknown');
  assert.equal(confirm(owner, prior.confirmation, 'wrong-level-fix').actionStatus, 'unknown');
  const recovered = read(owner, s.current, 6);
  assert.equal(recovered.tracking.phase, 'tracking');
  assert.equal(recovered.level.id, 'explicit-L2');
  assert.equal(recovered.anchorCount, 0);
  assert.equal(recovered.projection, null);
});

test('a registered page projection disappears during the gap and needs a newly solved pose', () => {
  const owner = createMissRetryPlanTrackingSession(STREAM_CONFIG);
  owner.setPhysicalLevel('explicit-L1');
  const vertices = [[0, 0, 0], [.7, .04, .03], [.4, .04, .03], [.1, .24, .03], [-.2, .04, .03], [-.3, .1, .03]];
  const points = [];
  for (let row = 0; row < 6; row++) for (let col = 0; col < 10; col++) {
    if (col !== 4 && col !== 5) points.push([(col - 4.5) * .45, (row - 2.5) * .45, 4 + ((col * 7 + row * 3) % 11) * .32]);
  }
  function features(index) {
    const rotation = index === 0 ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : s.R;
    return points.map((point, id) => {
      const q = [0, 1, 2].map(i => rotation.slice(i * 3, i * 3 + 3).reduce((sum, x, k) => sum + x * point[k], vertices[index][i]));
      return { id, point: [400 * q[0] / q[2] + 320, 410 * q[1] / q[2] + 240] };
    });
  }
  read(owner, features(0), 1);
  read(owner, features(1), 2);
  for (let i = 2; i <= 4; i++) {
    const current = read(owner, features(i), i + 1);
    const fixed = owner.confirmHere({ confirmation: current.confirmation, fixEventId: `plane-fix-${i}`,
      page: { ...page, xPct: .5 - vertices[i][0] * .1, yPct: .5 - vertices[i][1] * .1 } });
    assert.equal(fixed.anchorCount, i - 1);
    assert.equal(fixed.registrationStatus, i === 4 ? 'conditional-registration' : 'unknown');
  }
  const prior = read(owner, features(5), 6);
  assert.equal(prior.projection.status, 'conditional-projection');
  const corrupted = features(5).map((p, i) => ({ id: p.id, point: [40 + i * 137 % 560, 30 + i * 199 % 410] }));
  const gap = read(owner, corrupted, 7);
  assert.equal(gap.tracking.phase, 'retry-waiting');
  assert.equal(gap.tracking.pose, null);
  assert.equal(gap.confirmation, null);
  assert.equal(gap.projection, null);
  assert.equal(gap.registrationStatus, 'conditional-registration');
  assert.equal(gap.anchorCount, 3);
  assert.equal(owner.snapshot().point, null);
  assert.equal(confirm(owner, prior.confirmation, 'stale-plane-fix').actionReason, 'stale-or-foreign-fix-ticket');
  const recovered = read(owner, features(5), 8);
  assert.equal(recovered.tracking.phase, 'tracking');
  assert.equal(recovered.tracking.pose.effectiveReadOrdinal, 7);
  assert.equal(recovered.projection.status, 'conditional-projection');
  assert.equal(recovered.anchorCount, 3);
});
