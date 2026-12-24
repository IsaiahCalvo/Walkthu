// Hatch fill (Nightly, flag "hatch-fill"), after Survey's utils/hatchFill.js:
// a rectangle, ellipse or polygon can carry a line pattern inside it, over
// its fill colour, drawn in the shape's border colour. Stored as
// shape.hatch = pattern id.
//
// The lines are worked out here once, in page points, already cut to the
// shape's outline, so the page and the PDF export draw the same segments.
// They are laid out from the shape's middle, so they stay put as it moves.

export const HATCH_PATTERNS = [
  { id: "diagonal", label: "Diagonal lines", angles: [-45] },
  { id: "back-diagonal", label: "Back diagonal lines", angles: [45] },
  { id: "crosshatch", label: "Crosshatch", angles: [-45, 45] },
  { id: "horizontal", label: "Horizontal lines", angles: [0] },
  { id: "vertical", label: "Vertical lines", angles: [90] },
  { id: "grid", label: "Grid", angles: [0, 90] },
] as const;

export type HatchPattern = (typeof HATCH_PATTERNS)[number]["id"];

export const HATCH_PATTERN_IDS: readonly HatchPattern[] = HATCH_PATTERNS.map((p) => p.id);
/** Shapes that can hold a hatch. */
export const HATCH_SHAPE_KINDS = ["rect", "ellipse", "polygon"] as const;
/** Page points between lines, and the line width in page points. */
export const HATCH_SPACING_PT = 6;
export const HATCH_LINE_WIDTH_PT = 0.75;
/** Per direction, so a page-size shape stays cheap. */
export const HATCH_MAX_LINES = 1500;

type Pct = { xPct: number; yPct: number };
type Pt = { x: number; y: number };

export function isHatchPattern(value: unknown): value is HatchPattern {
  return typeof value === "string" && (HATCH_PATTERN_IDS as readonly string[]).includes(value);
}

export function canHoldHatch(kind: string | undefined): boolean {
  return (HATCH_SHAPE_KINDS as readonly string[]).includes(kind ?? "");
}

/**
 * The pattern's segments cut to the closed outline `ring` (page fractions),
 * on a page of `widthPt` x `heightPt`. Returned as page fractions, two points
 * per segment.
 */
export function hatchSegments(
  ring: readonly Pct[],
  pattern: HatchPattern,
  widthPt: number,
  heightPt: number,
): Array<[Pct, Pct]> {
  const spec = HATCH_PATTERNS.find((p) => p.id === pattern);
  if (!spec || !(widthPt > 0) || !(heightPt > 0)) return [];
  const pts: Pt[] = ring
    .filter((p) => Number.isFinite(p.xPct) && Number.isFinite(p.yPct))
    .map((p) => ({ x: p.xPct * widthPt, y: p.yPct * heightPt }));
  if (pts.length >= 2) {
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    if (first.x === last.x && first.y === last.y) pts.pop();
  }
  if (pts.length < 3) return [];
  const cx = pts.reduce((n, p) => n + p.x, 0) / pts.length;
  const cy = pts.reduce((n, p) => n + p.y, 0) / pts.length;
  const out: Array<[Pct, Pct]> = [];
  const toPct = (p: Pt): Pct => ({
    xPct: Math.round((p.x / widthPt) * 1e6) / 1e6,
    yPct: Math.round((p.y / heightPt) * 1e6) / 1e6,
  });
  for (const angle of spec.angles) {
    const rad = (angle * Math.PI) / 180;
    // Along the lines (dir) and across them (normal).
    const dir = { x: Math.cos(rad), y: Math.sin(rad) };
    const normal = { x: -dir.y, y: dir.x };
    // Each corner's place across the lines, from the middle.
    const across = pts.map((p) => (p.x - cx) * normal.x + (p.y - cy) * normal.y);
    const min = Math.min(...across);
    const max = Math.max(...across);
    let spacing = HATCH_SPACING_PT;
    if ((max - min) / spacing > HATCH_MAX_LINES) spacing = (max - min) / HATCH_MAX_LINES;
    const firstK = Math.ceil(min / spacing);
    const lastK = Math.floor(max / spacing);
    for (let k = firstK; k <= lastK; k += 1) {
      const offset = k * spacing;
      // Where the line crosses each edge, as a place along the line.
      const hits: number[] = [];
      for (let i = 0; i < pts.length; i += 1) {
        const a = pts[i]!;
        const b = pts[(i + 1) % pts.length]!;
        const da = across[i]! - offset;
        const db = across[(i + 1) % pts.length]! - offset;
        // Half-open rule so a line through a corner counts it once.
        if ((da < 0) === (db < 0)) continue;
        const t = da / (da - db);
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t;
        hits.push((x - cx) * dir.x + (y - cy) * dir.y);
      }
      hits.sort((p, q) => p - q);
      for (let h = 0; h + 1 < hits.length; h += 2) {
        const s = hits[h]!;
        const e = hits[h + 1]!;
        if (e - s < 1e-6) continue;
        const base = { x: cx + normal.x * offset, y: cy + normal.y * offset };
        out.push([
          toPct({ x: base.x + dir.x * s, y: base.y + dir.y * s }),
          toPct({ x: base.x + dir.x * e, y: base.y + dir.y * e }),
        ]);
      }
    }
  }
  return out;
}

// `hatchSegments` rounds to a millionth of the page: small enough on this one.
const LOCAL_PAGE_PT = 1000;

/**
 * The pattern's lines inside a closed outline given in points, y running down.
 * `turnedDeg` is how far clockwise the outline shows turned: the lines keep
 * their slant to the page, as they do on a mark drawn in the app.
 */
export function hatchLinesInside(
  ring: readonly Pt[],
  pattern: HatchPattern | "none" | undefined,
  turnedDeg = 0,
): Array<[Pt, Pt]> {
  if (!isHatchPattern(pattern) || ring.length < 3) return [];
  const rad = (turnedDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const shown = ring.map(({ x, y }) => ({
    xPct: (x * cos - y * sin) / LOCAL_PAGE_PT,
    yPct: (x * sin + y * cos) / LOCAL_PAGE_PT,
  }));
  const back = ({ xPct, yPct }: Pct): Pt => {
    const x = xPct * LOCAL_PAGE_PT;
    const y = yPct * LOCAL_PAGE_PT;
    return { x: x * cos + y * sin, y: y * cos - x * sin };
  };
  return hatchSegments(shown, pattern, LOCAL_PAGE_PT, LOCAL_PAGE_PT).map(([a, b]) => [back(a), back(b)]);
}
