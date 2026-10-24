// Source excerpts: Survey svgBoundingBox.js. Only line helpers needed by drawSnap.
const stableSum = (...values) => {
  if (values.some((value) => Number.isNaN(value))) return NaN;
  if (values.some((value) => !Number.isFinite(value))) {
    return values.reduce((sum, value) => sum + value, 0);
  }
  const direct = values.reduce((sum, value) => sum + value, 0);
  if (Number.isFinite(direct)) return direct;
  const scale = Math.max(0, ...values.map((value) => Math.abs(value)));
  if (scale === 0) return 0;
  return scale * values.reduce((sum, value) => sum + value / scale, 0);
};

const safeMidpoint = (low, high) => stableSum(low / 2, high / 2);

export function getLineEndpoints(obj) {
  const centerX = stableSum((obj.left ?? 0), (obj.width ?? 0) / 2);
  const centerY = stableSum((obj.top ?? 0), (obj.height ?? 0) / 2);
  return {
    x1: centerX + (obj.x1 ?? 0),
    y1: centerY + (obj.y1 ?? 0),
    x2: centerX + (obj.x2 ?? 0),
    y2: centerY + (obj.y2 ?? 0),
  };
}

/**
 * UX 2026-04-20: curve-inclusive bbox center for lines/arrows. This is
 * the shared rotation pivot used by renderLine's rotation wrapper, the
 * SVGSelectionOverlay's default rotate transform, the hit area + hover
 * glow wrapper, the single-click handle wrapper, and the endpoint +
 * midpoint drag compensation in useSVGInteraction. Pass absolute
 * endpoint coords (from getLineEndpoints) and the absolute midpoint
 * from obj.data.midpoint (or null for straight lines). Returns {x, y}.
 * Matches the min/max logic in getLineBBox exactly — if you edit one,
 * edit the other.
 */
export function computeLineBboxCenter(ep, midpoint) {
  const xs = [ep.x1, ep.x2];
  const ys = [ep.y1, ep.y2];
  if (midpoint) {
    const Cx = 2 * midpoint.x - 0.5 * ep.x1 - 0.5 * ep.x2;
    const Cy = 2 * midpoint.y - 0.5 * ep.y1 - 0.5 * ep.y2;
    const denomX = ep.x1 - 2 * Cx + ep.x2;
    const denomY = ep.y1 - 2 * Cy + ep.y2;
    if (Math.abs(denomX) > 1e-9) {
      const tx = (ep.x1 - Cx) / denomX;
      if (tx > 0 && tx < 1) {
        const o = 1 - tx;
        xs.push(o * o * ep.x1 + 2 * o * tx * Cx + tx * tx * ep.x2);
      }
    }
    if (Math.abs(denomY) > 1e-9) {
      const ty = (ep.y1 - Cy) / denomY;
      if (ty > 0 && ty < 1) {
        const o = 1 - ty;
        ys.push(o * o * ep.y1 + 2 * o * ty * Cy + ty * ty * ep.y2);
      }
    }
  }
  return {
    x: safeMidpoint(Math.min(...xs), Math.max(...xs)),
    y: safeMidpoint(Math.min(...ys), Math.max(...ys)),
  };
}
