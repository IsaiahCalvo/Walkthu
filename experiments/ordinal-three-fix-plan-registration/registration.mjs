/** Original MIT. Conditional empirical geometry only; no source/fix/physical authority. */
export const THREE_FIX_POLICY = Object.freeze({
  protocol: 'walkthu-three-fix-empirical-plan-similarity/v1',
  anchors: 3, minimumPageChordPx: 10, minimumNormalizedDoubleArea: .02,
  maximumNormalizedEdgeMismatch: .01, maximumAnchorResidualFraction: .005,
  maximumOutOfPlaneFraction: .01, maximumAbsoluteGaugeCoordinate: 1e100,
  maximumPageDimensionPx: 1e9,
});
const registrations = new WeakMap();
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const sub = (a, b) => a.map((value, i) => value - b[i]);
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const norm = value => Math.hypot(...value);
const freeze = value => {
  if (value !== null && typeof value === 'object') { for (const child of Object.values(value)) freeze(child); Object.freeze(value); }
  return value;
};
function data(value, keys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Object.getOwnPropertySymbols(value).length) throw Error('data-object-required');
  const fields = Object.getOwnPropertyDescriptors(value);
  if (Object.keys(fields).length !== keys.length || keys.some(key => !fields[key] || !('value' in fields[key]))) throw Error('exact-data-fields');
  return Object.fromEntries(keys.map(key => [key, fields[key].value]));
}
function text(value, cap = 256) {
  if (typeof value !== 'string' || !value.trim() || value.length > cap || /[\u0000-\u001f\u007f]/u.test(value)) throw Error('text-bound');
  return value;
}
function finite(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('finite-number-required');
  return value;
}
function ordinal(value) {
  if (!Number.isSafeInteger(value) || value < 1) throw Error('positive-sequence-required');
  return value;
}
function array(value, size) {
  if (!Array.isArray(value) || value.length !== size || Reflect.ownKeys(value).length !== size + 1) throw Error('exact-array-size');
  return Array.from({ length: size }, (_, i) => {
    const field = Object.getOwnPropertyDescriptor(value, String(i));
    if (!field || !('value' in field)) throw Error('data-array-required');
    return field.value;
  });
}
function position(value) {
  const point = array(value, 3).map(finite);
  if (point.some(x => Math.abs(x) > THREE_FIX_POLICY.maximumAbsoluteGaugeCoordinate)) throw Error('gauge-coordinate-numerical-bound');
  return point;
}
function page(value) {
  const p = data(value, ['documentId', 'assetId', 'pageIndex', 'width', 'height', 'xPct', 'yPct']);
  text(p.documentId); text(p.assetId);
  if (!Number.isSafeInteger(p.pageIndex) || p.pageIndex < 0) throw Error('page-index');
  for (const name of ['width', 'height']) if (finite(p[name]) <= 0 || p[name] > THREE_FIX_POLICY.maximumPageDimensionPx) throw Error('page-dimension');
  for (const name of ['xPct', 'yPct']) if (finite(p[name]) < 0 || p[name] > 1) throw Error('page-point-outside');
  return p;
}
const pageKey = p => JSON.stringify([p.documentId, p.assetId, p.pageIndex, p.width, p.height]);
const distances = points => [[0, 1], [0, 2], [1, 2]].map(([a, b]) => norm(sub(points[a], points[b])));
const unknown = reason => freeze({ protocol: THREE_FIX_POLICY.protocol, status: 'unknown', reason: String(reason).slice(0,160), registration: null,
  physicalUp: null, floorId: null, metricScale: null, walkingHeadingRad: null, fixAuthorityQualified: false });

/** Exactly three already-confirmed, past/current, same-world positions and same-page taps.
 * The declaration joins below are NOT evidence that these were genuine confirmations.
 * A future owner must capture those independently. No provider pose/yaw/up setter exists.
 */
export function registerThreeFixPlan(value) {
  try {
    const input = data(value, ['worldKey', 'anchors']), worldKey = text(input.worldKey, 4096);
    const anchors = array(input.anchors, 3).map(raw => {
      const a = data(raw, ['fixEventId', 'worldKey', 'sequence', 'position', 'page']);
      if (a.worldKey !== worldKey) throw Error('anchor-world-conflict');
      return { fixEventId: text(a.fixEventId), sequence: ordinal(a.sequence), position: position(a.position), page: page(a.page) };
    });
    if (new Set(anchors.map(a => a.fixEventId)).size !== 3) throw Error('three-distinct-fix-events-required');
    if (anchors[0].sequence >= anchors[1].sequence || anchors[1].sequence >= anchors[2].sequence) throw Error('anchor-chronology');
    const heldPage = pageKey(anchors[0].page);
    if (anchors.some(a => pageKey(a.page) !== heldPage)) throw Error('same-page-required');
    const source = anchors.map(a => a.position), target = anchors.map(a => [a.page.xPct*a.page.width, a.page.yPct*a.page.height]);
    const sourceEdges = distances(source), pageEdges = distances(target);
    const sourceSpan = Math.max(...sourceEdges), pageSpan = Math.max(...pageEdges);
    if (!sourceEdges.every(x => Number.isFinite(x) && x > 0)) throw Error('coincident-or-nonfinite-gauge-anchors');
    if (!pageEdges.every(x => Number.isFinite(x) && x >= THREE_FIX_POLICY.minimumPageChordPx)) throw Error('page-anchors-too-close');
    const deltas = source.map(p => sub(p, source[0]).map(x => x/sourceSpan));
    const e1 = deltas[1].map(x => x/norm(deltas[1]));
    const along = dot(deltas[2], e1), side = deltas[2].map((x, i) => x-along*e1[i]);
    const sourceArea = norm(cross(deltas[1], deltas[2]));
    const pageDeltas = target.map(p => sub(p, target[0]).map(x => x/pageSpan));
    const signedPageArea = pageDeltas[1][0]*pageDeltas[2][1]-pageDeltas[1][1]*pageDeltas[2][0];
    if (![sourceArea, signedPageArea].every(Number.isFinite) || sourceArea < THREE_FIX_POLICY.minimumNormalizedDoubleArea ||
        Math.abs(signedPageArea) < THREE_FIX_POLICY.minimumNormalizedDoubleArea) throw Error('nearly-collinear-anchor-triangle');
    const e2 = side.map(x => x/norm(side)), n = cross(e1, e2), normal = n.map(x => x/norm(n));
    const source2 = deltas.map(d => [dot(d, e1), dot(d, e2)]);
    const edgeMismatch = Math.max(...sourceEdges.map((length, i) => Math.abs(length/sourceSpan-pageEdges[i]/pageSpan)));
    if (!Number.isFinite(edgeMismatch) || edgeMismatch > THREE_FIX_POLICY.maximumNormalizedEdgeMismatch) throw Error('inconsistent-triangle-shape');
    // The ordered third tap fixes a page reflection relative to this empirical basis.
    // Its sign is NOT a source handedness, horizontal-plane or physical-up claim.
    const reflection = signedPageArea > 0 ? 1 : -1;
    const mean = points => [0, 1].map(i => points.reduce((sum, p) => sum+p[i]/3, 0));
    const sourceMean = mean(source2), targetMean = mean(pageDeltas);
    const q = source2.map(p => [p[0]-sourceMean[0], reflection*(p[1]-sourceMean[1])]);
    const p = pageDeltas.map(p => sub(p, targetMean));
    const denominator = q.reduce((sum, v) => sum+dot(v, v), 0);
    const a = q.reduce((sum, v, i) => sum+v[0]*p[i][0]+v[1]*p[i][1], 0)/denominator;
    const b = q.reduce((sum, v, i) => sum+v[0]*p[i][1]-v[1]*p[i][0], 0)/denominator;
    const scale = Math.hypot(a, b);
    if (![denominator, a, b, scale].every(Number.isFinite) || denominator <= 0 || scale <= 0) throw Error('invalid-similarity-arithmetic');
    const map = local => {
      const x = local[0]-sourceMean[0], y = reflection*(local[1]-sourceMean[1]);
      return [target[0][0]+pageSpan*(targetMean[0]+a*x-b*y), target[0][1]+pageSpan*(targetMean[1]+b*x+a*y)];
    };
    const residuals = source2.map((local, i) => norm(sub(map(local), target[i])));
    const maximumAnchorResidualFraction = Math.max(...residuals)/pageSpan;
    if (!residuals.every(Number.isFinite) || maximumAnchorResidualFraction > THREE_FIX_POLICY.maximumAnchorResidualFraction) throw Error('inconsistent-anchor-residuals');
    const gaugeToPagePixels = scale*pageSpan/sourceSpan;
    if (!Number.isFinite(gaugeToPagePixels) || gaugeToPagePixels <= 0) throw Error('unrepresentable-gauge-to-page-scale');
    const ticket = Object.freeze({ protocol: 'walkthu-local-three-fix-registration-ticket/v1' });
    const model = freeze({ worldKey, anchors, origin: source[0], sourceSpan, pageSpan, e1, e2, normal,
      sourceMean, targetMean, targetOrigin: target[0], a, b, reflection });
    registrations.set(ticket, model);
    return freeze({ protocol: THREE_FIX_POLICY.protocol, status: 'conditional-registration', registration: ticket,
      basis: 'three-explicit-position-confirmations-empirical-plane-similarity-assumption',
      worldKey, page: { documentId: anchors[0].page.documentId, assetId: anchors[0].page.assetId,
        pageIndex: anchors[0].page.pageIndex, width: anchors[0].page.width, height: anchors[0].page.height },
      anchorEventIds: anchors.map(a => a.fixEventId), effectiveAfterSequence: anchors[2].sequence,
      residualsPx: residuals, anchorDenominator: 3, maximumAnchorResidualFraction, normalizedEdgeMismatch: edgeMismatch,
      sourceNormalizedDoubleArea: sourceArea, pageNormalizedDoubleArea: Math.abs(signedPageArea),
      pageReflectionRelativeToOrderedEmpiricalBasis: reflection,
      gaugeToPagePixels,
      physicalUp: null, floorId: null, metricScale: null, walkingHeadingRad: null,
      fixAuthorityQualified: false, horizontalPlaneQualified: false, sourceHandednessQualified: false });
  } catch (error) { return unknown(error instanceof Error ? error.message : 'unreadable-registration'); }
}

/** Pure future-point query. No new fit/correction, and no chronological-owner authority. */
export function projectThreeFixPlan(ticket, value) {
  try {
    const m = registrations.get(ticket);
    if (!m) throw Error('unissued-or-cloned-registration');
    const input = data(value, ['worldKey', 'sequence', 'position']);
    if (input.worldKey !== m.worldKey) throw Error('current-world-conflict');
    const sequence = ordinal(input.sequence);
    if (sequence <= m.anchors[2].sequence) throw Error('no-retrospective-projection');
    const delta = sub(position(input.position), m.origin).map(x => x/m.sourceSpan);
    const outOfPlaneFraction = Math.abs(dot(delta, m.normal));
    if (!Number.isFinite(outOfPlaneFraction) || outOfPlaneFraction > THREE_FIX_POLICY.maximumOutOfPlaneFraction) throw Error('outside-empirical-plane-unknown');
    const x = dot(delta, m.e1)-m.sourceMean[0], y = m.reflection*(dot(delta, m.e2)-m.sourceMean[1]);
    const pixel = [m.targetOrigin[0]+m.pageSpan*(m.targetMean[0]+m.a*x-m.b*y),
      m.targetOrigin[1]+m.pageSpan*(m.targetMean[1]+m.b*x+m.a*y)];
    if (!pixel.every(Number.isFinite)) throw Error('nonfinite-projection');
    const page = m.anchors[0].page, xPct = pixel[0]/page.width, yPct = pixel[1]/page.height;
    return freeze({ protocol: THREE_FIX_POLICY.protocol, status: 'conditional-projection', sequence,
      point: { documentId: page.documentId, assetId: page.assetId, pageIndex: page.pageIndex,
        width: page.width, height: page.height, xPct, yPct, inside: xPct >= 0 && xPct <= 1 && yPct >= 0 && yPct <= 1 },
      anchorDenominator: 3, outOfPlaneFraction, refit: false, empiricalPlaneOnly: true,
      physicalUp: null, floorId: null, metricScale: null, walkingHeadingRad: null, fixAuthorityQualified: false });
  } catch (error) { return unknown(error instanceof Error ? error.message : 'unreadable-projection'); }
}
