import test from 'node:test';
import assert from 'node:assert/strict';
import { registerThreeFixPlan as register, projectThreeFixPlan as project, THREE_FIX_POLICY as POLICY } from './registration.mjs';
const copy = value => JSON.parse(JSON.stringify(value));
const point = (x, y) => ({ documentId: 'same-document', assetId: 'same-revision', pageIndex: 2, width: 1000, height: 800, xPct: x/1000, yPct: y/800 });
function fixture() {
  return { worldKey: 'owned-camera-gauge-declaration', anchors: [
    { fixEventId: 'fix1', worldKey: 'owned-camera-gauge-declaration', sequence: 1, position: [0, 0, 0], page: point(200, 300) },
    { fixEventId: 'fix2', worldKey: 'owned-camera-gauge-declaration', sequence: 2, position: [2, 0, 0], page: point(400, 300) },
    { fixEventId: 'fix3', worldKey: 'owned-camera-gauge-declaration', sequence: 3, position: [0, 2, 0], page: point(200, 500) },
  ] };
}
const query = (position = [.5, 1, 0], sequence = 4, worldKey = 'owned-camera-gauge-declaration') => ({ worldKey, sequence, position });
const close = (actual, expected) => assert.ok(Math.abs(actual-expected) < 1e-9, `${actual} differs from ${expected}`);
function mapped(f = fixture(), position = [.5, 1, 0]) {
  const r = register(f); assert.equal(r.status, 'conditional-registration');
  const p = project(r.registration, query(position)); assert.equal(p.status, 'conditional-projection'); return { r, p };
}

test('three full anchors define only a conditional empirical mapping and all residual denominators', () => {
  const { r, p } = mapped(); close(p.point.xPct, .25); close(p.point.yPct, .5);
  assert.equal(r.anchorDenominator, 3); assert.equal(r.residualsPx.length, 3);
  r.residualsPx.forEach(x => close(x, 0)); assert.equal(r.physicalUp, null); assert.equal(r.floorId, null);
  assert.equal(r.fixAuthorityQualified, false); assert.equal(r.horizontalPlaneQualified, false); assert.equal(r.metricScale, null);
});
test('reflection relative to ordered empirical basis is explicit and preserves all three taps', () => {
  const f = fixture(); f.anchors[2].page = point(200, 100); const { r, p } = mapped(f);
  assert.equal(r.pageReflectionRelativeToOrderedEmpiricalBasis, -1); close(p.point.xPct, .25); close(p.point.yPct, .25);
  assert.equal(r.sourceHandednessQualified, false);
});
test('arbitrary in-page rotation and translation preserve the authored mapping', () => {
  const f = fixture(); [point(400, 300), point(400, 500), point(200, 300)].forEach((p, i) => { f.anchors[i].page = p; });
  const { p } = mapped(f); close(p.point.xPct, .3); close(p.point.yPct, .4375);
});
test('camera-gauge translation leaves page prediction invariant', () => {
  const f = fixture(), offset = [12, -8, 3]; f.anchors.forEach(a => { a.position = a.position.map((x, i) => x+offset[i]); });
  const { p } = mapped(f, [.5, 1, 0].map((x, i) => x+offset[i])); close(p.point.xPct, .25); close(p.point.yPct, .5);
});
test('tilted 3D camera basis does not require physical up or source XY projection', () => {
  const transform = ([x, y, z]) => [.8*x+.6*z, y, -.6*x+.8*z];
  const f = fixture(); f.anchors.forEach(a => { a.position = transform(a.position); });
  const { p } = mapped(f, transform([.5, 1, 0])); close(p.point.xPct, .25); close(p.point.yPct, .5); assert.equal(p.physicalUp, null);
});
test('arbitrary positive camera-gauge scale leaves prediction invariant within numerical bounds', () => {
  for (const scale of [.0001, .2, 7, 1000000]) {
    const f = fixture(); f.anchors.forEach(a => { a.position = a.position.map(x => x*scale); });
    const { p } = mapped(f, [.5, 1, 0].map(x => x*scale)); close(p.point.xPct, .25); close(p.point.yPct, .5);
  }
});
test('reflected 3D gauge is a coordinate change, never physical handedness evidence', () => {
  const f = fixture(); f.anchors.forEach(a => { a.position[0] *= -1; });
  const { p } = mapped(f, [-.5, 1, 0]); close(p.point.xPct, .25); close(p.point.yPct, .5);
});
test('all six authored anchor orders preserve mapping when chronological confirmations follow that order', () => {
  for (const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]) {
    const f = fixture(); f.anchors = order.map((i, index) => ({ ...f.anchors[i], sequence: index+1 }));
    const { p } = mapped(f); close(p.point.xPct, .25); close(p.point.yPct, .5);
  }
});
test('exactly three confirmations are required, with no duplicate or missing anchor denominator', () => {
  for (const n of [0,1,2,4]) { const f = fixture(); f.anchors = Array.from({ length: n }, (_, i) => copy(f.anchors[i%3])); assert.equal(register(f).status, 'unknown'); }
});
test('coincident camera positions reject rather than choosing an arbitrary plane', () => {
  const f = fixture(); f.anchors[1].position = [...f.anchors[0].position]; assert.equal(register(f).status, 'unknown');
});
test('coincident or nearly coincident page taps are rejected', () => {
  for (const dx of [0, 9]) { const f = fixture(); f.anchors[1].page = point(200+dx, 300); assert.equal(register(f).status, 'unknown'); }
});
test('collinear camera positions cannot supply the missing plane', () => {
  const f = fixture(); f.anchors[2].position = [4, 0, 0]; assert.equal(register(f).reason, 'nearly-collinear-anchor-triangle');
});
test('nearly collinear camera positions fail the fixed dimensionless area gate', () => {
  const f = fixture(); f.anchors[2].position = [1, 1e-6, 0]; assert.equal(register(f).reason, 'nearly-collinear-anchor-triangle');
});
test('collinear and nearly collinear page triangles are rejected independently', () => {
  for (const dy of [0, .001]) { const f = fixture(); f.anchors[2].page = point(600, 300+dy); assert.equal(register(f).reason, 'nearly-collinear-anchor-triangle'); }
});
test('inconsistent noncollinear triangles cannot silently choose an affine shear', () => {
  const f = fixture(); f.anchors[2].position = [0, 3, 0]; assert.equal(register(f).reason, 'inconsistent-triangle-shape');
});
test('an inconsistent third tap fails instead of ignoring its residual', () => {
  const f = fixture(); f.anchors[2].page = point(300, 500); assert.equal(register(f).status, 'unknown');
});
test('future departure from empirical plane remains unknown and cannot refit it', () => {
  const r = register(fixture()); const p = project(r.registration, query([.5, 1, .1]));
  assert.equal(p.status, 'unknown'); assert.equal(p.reason, 'outside-empirical-plane-unknown');
  const again = project(r.registration, query()); close(again.point.xPct, .25); assert.equal(again.refit, false);
});
test('small tolerated plane residual remains explicit and is not a physical error estimate', () => {
  const { p } = mapped(fixture(), [.5, 1, .001]); assert.ok(p.outOfPlaneFraction > 0);
  assert.equal(p.empiricalPlaneOnly, true); assert.equal(p.metricScale, null);
});
test('projection before or at the last confirmation is forbidden without retrospective route fitting', () => {
  const r = register(fixture()); for (const n of [1,2,3]) assert.equal(project(r.registration, query([.5,1,0], n)).reason, 'no-retrospective-projection');
});
test('out-of-page future coordinates are explicit and never clamped', () => {
  const { p } = mapped(fixture(), [20, 0, 0]); assert.equal(p.point.inside, false); assert.ok(p.point.xPct > 1);
});
test('same-page scope includes document, asset revision, page index and actual page size', () => {
  for (const [key, value] of [['documentId','foreign'],['assetId','new-revision'],['pageIndex',3],['width',999],['height',799]]) {
    const f = fixture(); f.anchors[1].page[key] = value; assert.equal(register(f).reason, 'same-page-required');
  }
});
test('anchor world conflicts and future world replacement are unknown', () => {
  const f = fixture(); f.anchors[1].worldKey = 'different-world'; assert.equal(register(f).status, 'unknown');
  const r = register(fixture()); assert.equal(project(r.registration, query([.5,1,0], 4, 'different-world')).reason, 'current-world-conflict');
});
test('fix events and source sequences must be distinct and strictly chronological', () => {
  const f = fixture(); f.anchors[2].fixEventId = f.anchors[0].fixEventId; assert.equal(register(f).status, 'unknown');
  const g = fixture(); g.anchors[2].sequence = 2; assert.equal(register(g).reason, 'anchor-chronology');
});
test('nonfinite positions, tap coordinates and source sequence cannot produce a model', () => {
  for (const x of [NaN, Infinity, -Infinity, '0', null]) {
    const f = fixture(); f.anchors[1].position[0] = x; assert.equal(register(f).status, 'unknown');
    const g = fixture(); g.anchors[1].page.xPct = x; assert.equal(register(g).status, 'unknown');
  }
  const f = fixture(); f.anchors[1].sequence = 1.5; assert.equal(register(f).status, 'unknown');
});
test('unbounded coordinates and an unrepresentable gauge scale remain unknown', () => {
  const f = fixture(); f.anchors[1].position[0] = 1e101; assert.equal(register(f).status, 'unknown');
  const g = fixture(); g.anchors.forEach(a => { a.position = a.position.map(x => x*1e-320); }); assert.equal(register(g).status, 'unknown');
});
test('caller mutation cannot revise registered anchors, page or future results', () => {
  const f = fixture(), r = register(f); f.anchors[0].position[0] = 99; f.anchors[0].page.width = 99; f.worldKey = 'replacement';
  const p = project(r.registration, query()); close(p.point.xPct, .25); assert.equal(p.point.width, 1000);
  assert.ok(Object.isFrozen(r.residualsPx)); assert.throws(() => r.anchorEventIds.push('extra'));
});
test('serialized or caller-appointed ticket and verified/up flags cannot appoint authority', () => {
  const r = register(fixture()); assert.equal(project(copy(r.registration), query()).status, 'unknown');
  assert.equal(register({ ...fixture(), verified: true }).status, 'unknown');
  assert.equal(register({ ...fixture(), physicalUp: [0,0,1] }).status, 'unknown');
});
test('accessor inputs are rejected without invoking an accessor-supplied confirmation', () => {
  const f = fixture(); let calls = 0; Object.defineProperty(f.anchors[1], 'position', { get() { calls++; return [2,0,0]; } });
  assert.equal(register(f).status, 'unknown'); assert.equal(calls, 0);
});
test('policy is fixed before source evaluation and has no threshold fitter or future correction setter', () => {
  assert.ok(Object.isFrozen(POLICY)); assert.equal(POLICY.anchors, 3); assert.equal(POLICY.maximumOutOfPlaneFraction, .01);
  const r = register(fixture()); const before = copy(r.residualsPx); project(r.registration, query([30,40,0], 100));
  assert.deepEqual(r.residualsPx, before); assert.equal(r.walkingHeadingRad, null);
});
