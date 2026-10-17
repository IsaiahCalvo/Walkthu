// Original MIT authored pixels. No public rows, fitted correspondences or graph-health claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VisualFeatureTracker } from './tracker.js';
import { FeatureObservationAdapter } from './feature-observations.js';
import { readFileSync } from 'node:fs';
import { QuotaReplenishingFeatureTracker as LegacyQuota } from '../jsfeat-replenishment-quota/tracker.mjs';
import { ReplenishingFeatureTracker } from '../jsfeat-replenishment/tracker.mjs';
import { ContinuousVisualFeatureTracker as QuotaReplenishingFeatureTracker, CONTINUOUS_FEATURE_PROCESSING as REPLENISHMENT_QUOTA } from './continuous-tracker.js';

const width = 512, height = 256;
function pixels(dx, revealRight) {
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sourceX = x - dx;
    const texture = ((Math.floor(sourceX / 5) * 73856093 ^ Math.floor(y / 5) * 19349663) >>> 0) % 220 + 15;
    const fade = Math.max(0, Math.min(1, (sourceX - 32) / 24, (192 - sourceX) / 24, (y - 16) / 24, (height - 16 - y) / 24));
    // Strong newly revealed corners rank before the weaker carried region.
    data[y * width + x] = sourceX >= 224 && revealRight ? texture : 80 + Math.floor(texture * .3 * fade);
  }
  return data;
}
function frame(index, revealRight = true) {
  return { frameId: 'authored-quota-coordinates', epoch: 'authored-1', imageTransformId: 'authored-no-transform',
    width, height, format: 'gray8', stride: width, data: pixels(index * 2, revealRight), nativeFrameId: null,
    callbackFrameId: `authored-callback-${index}`, callbackSequence: index,
    receiptClock: { id: 'authored-receipt', epoch: 'authored-1', value: index * 50 + 1, unit: 'ms' },
    presentationClock: null, mediaClock: null, captureClock: null };
}
const bbox = points => (Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x))) *
  (Math.max(...points.map(p => p.y)) - Math.min(...points.map(p => p.y))) / (width * height);

test('quota is derived from unchanged30support/.5ratio and leaves initial seeds byte-compatible', () => {
  assert.equal(REPLENISHMENT_QUOTA.futurePoolTarget, 60);
  const baseline = new VisualFeatureTracker(), candidate = new QuotaReplenishingFeatureTracker();
  assert.equal(JSON.stringify(candidate.accept(frame(0))), JSON.stringify(baseline.accept(frame(0))));
  assert.deepEqual(candidate.previous.points, baseline.previous.points);
  assert.equal(candidate.lastReplenishment.added, 0);
});

test('31 actual carried points survive new-region occlusion under60quota while naive80 loses ratio', () => {
  const trackers = [new VisualFeatureTracker(), new ReplenishingFeatureTracker(), new QuotaReplenishingFeatureTracker()];
  const adapters = trackers.map((_, i) => new FeatureObservationAdapter({ streamId: `authored-quota-${i}` }));
  const seeds = trackers.map(t => t.accept(frame(0, false)));
  seeds.forEach(result => assert.equal(result.state, 'seeded'));
  assert.deepEqual(seeds[0], seeds[1]); assert.deepEqual(seeds[0], seeds[2]);
  // Explicit sparse seed fixture, as in prior research. Later correspondences
  // are actual pinned forward/backward LK; no observation/ID is fabricated.
  const carried = trackers[0].previous.points.filter(p => p.x >= 60 && p.x <= 160 && p.y >= 48 && p.y <= 208).slice(0, 31);
  assert.equal(carried.length, 31);
  assert.ok(bbox(carried) >= .05, 'pixel geometry meets existing bbox threshold; no LMDB maturity inference');
  trackers.forEach((t, i) => { t.previous.points = carried.map(p => ({ ...p })); adapters[i].accept(seeds[i]); });
  const first = trackers.map(t => t.accept(frame(1, true)));
  assert.equal(first[0].state, 'tracked'); assert.equal(first[0].tracks.length, 31);
  assert.deepEqual(first[0], first[1]); assert.deepEqual(first[0], first[2]);
  const observed = first.map((r, i) => adapters[i].accept(r));
  observed.forEach(p => assert.equal(p.observations.length, 31));
  assert.equal(trackers[1].previous.points.length, 80);
  assert.equal(trackers[2].previous.points.length, 60);
  for (const t of trackers.slice(1)) {
    assert.deepEqual(t.previous.points.slice(0, 31), first[0].tracks.map(t => t.to));
    assert.ok(t.previous.points.slice(31).every(p => p.x >= 226), 'only the next occluded strong region is added');
  }
  const next = trackers.map(t => t.accept(frame(2, false)));
  assert.equal(next[0].state, 'tracked'); assert.equal(next[0].tracks.length, 31);
  assert.equal(next[1].state, 'unknown'); assert.equal(next[1].reason, 'insufficient-consistent-tracks');
  assert.ok(next[1].quality.retained >= 30); assert.ok(next[1].quality.retainedRatio < .5);
  assert.equal(next[2].state, 'tracked'); assert.equal(next[2].tracks.length, 31);
  assert.ok(next[2].quality.retainedRatio >= .5); assert.ok(bbox(next[2].tracks.map(t => t.to)) >= .05);
  const packets = next.map((r, i) => adapters[i].accept(r));
  assert.equal(packets[1].observations.length, 0); assert.ok(packets[1].retiredFeatureIds.length > 0);
  const existing = new Set(observed[2].observations.map(p => p.featureId));
  assert.equal(packets[2].observations.filter(p => existing.has(p.featureId)).length, 31);
});

test('new points emit only after real later flow with fresh IDs; old coordinates stay exact', () => {
  const tracker = new QuotaReplenishingFeatureTracker(), adapter = new FeatureObservationAdapter({ streamId: 'authored-deferred' });
  adapter.accept(tracker.accept(frame(0, false)));
  tracker.previous.points = tracker.previous.points.slice(0, 31);
  const current = tracker.accept(frame(1)), packet = adapter.accept(current);
  assert.equal(current.state, 'tracked'); assert.equal(packet.observations.length, current.tracks.length);
  assert.ok(tracker.lastReplenishment.added > 0);
  assert.deepEqual(tracker.previous.points.slice(0, current.tracks.length), current.tracks.map(t => t.to));
  const ids = new Set(packet.observations.map(p => p.featureId)), maximum = Math.max(...ids);
  const later = adapter.accept(tracker.accept(frame(2)));
  const fresh = later.observations.filter(p => !ids.has(p.featureId));
  assert.ok(fresh.length > 0); assert.ok(fresh.every(p => p.featureId > maximum && p.lineage === 'new'));
  assert.ok(later.observations.some(p => ids.has(p.featureId)));
  assert.equal(new Set(later.observations.map(p => p.featureId)).size, later.observations.length);
});

test('full pools keep80 initial points; empty, frozen, gap and rollback retain original unknown/reset semantics', () => {
  const candidate = new QuotaReplenishingFeatureTracker(), baseline = new VisualFeatureTracker();
  const a = candidate.accept(frame(0)), b = baseline.accept(frame(0));
  assert.deepEqual(a, b); assert.equal(candidate.previous.points.length, baseline.previous.points.length);
  const next = candidate.accept(frame(1));
  if (next.quality.retained >= 60) assert.equal(candidate.lastReplenishment.added, 0);
  const repeated = frame(2); repeated.data = pixels(2, true);
  assert.equal(candidate.accept(repeated).reason, 'repeated-pixels-capture-freshness-unknown');
  assert.equal(candidate.lastReplenishment.added, 0); assert.equal(candidate.previous, null);
  const empty = frame(3); empty.data = new Uint8Array(width * height);
  assert.equal(candidate.accept(empty).state, 'unknown'); assert.equal(candidate.lastReplenishment.added, 0);
  candidate.accept(frame(4)); candidate.accept(frame(5));
  assert.equal(candidate.accept(frame(4)).reason, 'nonincreasing-source-clock');
  assert.equal(candidate.lastReplenishment.added, 0);
  candidate.accept(frame(6));
  assert.equal(candidate.accept(frame(20)).reason, 'receipt-gap'); assert.equal(candidate.lastReplenishment.added, 0);
});


test('copied helper is exact existing licensed source; runtime imports stay inside existing Metro root', () => {
  const source = readFileSync(new URL('./continuous-tracker.js', import.meta.url), 'utf8');
  const original = readFileSync(new URL('../jsfeat-replenishment/tracker.mjs', import.meta.url), 'utf8');
  const helper = original.slice(original.indexOf('export function replenish('), original.indexOf('\n\nexport class'))
    .replace('export function', 'function');
  assert.ok(source.includes(helper));
  assert.deepEqual([...source.matchAll(/from ['"]([^'"]+)['"]/g)].map(m => m[1]),
    ['./vendor/jsfeat-selected.cjs', './tracker.js']);
  assert.equal(REPLENISHMENT_QUOTA.id, 'visual-feature-continuous-quota60-v1');
  assert.ok(Object.isFrozen(REPLENISHMENT_QUOTA));
});

test('production-compatible local class matches the existing qualified quota implementation over20 authored reads', () => {
  const candidate = new QuotaReplenishingFeatureTracker(), previous = new LegacyQuota();
  for (let index = 0; index < 20; index++) {
    const input = frame(index, index % 7 !== 6);
    assert.deepEqual(candidate.accept(input), previous.accept(input));
    assert.deepEqual(candidate.lastReplenishment, previous.lastReplenishment);
    assert.deepEqual(candidate.previous?.points, previous.previous?.points);
  }
});

test('rotation is pixel evidence only and reset cannot resurrect retired feature IDs', () => {
  const width = 160, height = 120, original = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    original[y * width + x] = ((Math.floor(x / 5) * 73856093 ^ Math.floor(y / 5) * 19349663) >>> 0) % 220 + 15;
  }
  function rotated(index) {
    const data = new Uint8Array(original.length), angle = index * .015;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const tx = x - width / 2, ty = y - height / 2;
      const sx = Math.round(Math.cos(angle) * tx + Math.sin(angle) * ty + width / 2);
      const sy = Math.round(-Math.sin(angle) * tx + Math.cos(angle) * ty + height / 2);
      data[y * width + x] = sx >= 0 && sx < width && sy >= 0 && sy < height ? original[sy * width + sx] : 0;
    }
    return { ...frame(index), width, height, stride: width, data };
  }
  const tracker = new QuotaReplenishingFeatureTracker(), baseline = new VisualFeatureTracker();
  const adapter = new FeatureObservationAdapter({ streamId: 'authored-local-rotation' });
  assert.deepEqual(tracker.accept(rotated(0)), baseline.accept(rotated(0)));
  const first = tracker.accept(rotated(1)), firstBaseline = baseline.accept(rotated(1));
  assert.deepEqual(first, firstBaseline); assert.equal(first.state, 'tracked');
  const observed = adapter.accept(first);
  assert.equal(observed.state, 'observed');
  assert.equal(observed.metricPose, null); assert.equal(observed.walkingHeadingRad, null);
  assert.equal(observed.walkingState, 'unknown');
  const oldIds = observed.observations.map(point => point.featureId);
  assert.ok(oldIds.length >= 8);
  tracker.reset();
  assert.equal(tracker.previous, null); assert.equal(tracker.lastReplenishment.added, 0);
  const seed = adapter.accept(tracker.accept(rotated(2)));
  assert.equal(seed.state, 'seeded'); assert.deepEqual(seed.retiredFeatureIds, oldIds);
  const next = adapter.accept(tracker.accept(rotated(3)));
  assert.equal(next.state, 'observed');
  assert.ok(next.observations.every(point => point.featureId > Math.max(...oldIds) && point.lineage === 'new'));
});
