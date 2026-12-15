/**
 * Text highlights: marks laid over a sheet's own text, after Survey's text
 * markups. Each covers up to 32 boxes ("quads", one per line run) and keeps
 * the words it covers, so the Markups list and exported PDFs can show them.
 * The database checks the same shape (private.annotation_stroke_point_count).
 */
export type TextMarkupPoint = { xPct: number; yPct: number };
/** Top-left, top-right, bottom-left, bottom-right, as PDF QuadPoints order them. */
export type TextMarkupQuad = [TextMarkupPoint, TextMarkupPoint, TextMarkupPoint, TextMarkupPoint];
export const TEXT_MARKUP_KINDS = ["highlight", "underline", "strikeout", "squiggly"] as const;
export type TextMarkupKind = (typeof TEXT_MARKUP_KINDS)[number];
export type TextMarkup = { kind: TextMarkupKind; text: string; quads: TextMarkupQuad[] };

/**
 * Where an underline or strikeout line sits in a line box, from its top
 * (0) to its bottom (1), and how thick it is as a share of the box height.
 * Text boxes span ascender to descender, so the baseline is near 0.82.
 */
export function markupLinePlacement(kind: TextMarkupKind): { at: number; thickness: number } | null {
  if (kind === "underline") return { at: 0.86, thickness: 0.07 };
  if (kind === "strikeout") return { at: 0.55, thickness: 0.07 };
  if (kind === "squiggly") return { at: 0.86, thickness: 0.06 };
  return null;
}

type Xy = { x: number; y: number };

/**
 * A squiggly line's zigzag from a to b. `across` points from the line to one
 * side (down the words) with the wave's height as its length; the wave
 * steps about every `step` along the line. Works in any 2-D space, so the
 * viewer and the PDF export draw the same wave.
 */
export function squigglyPoints(a: Xy, b: Xy, across: Xy, step: number): Xy[] {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const count = Math.max(2, Math.round(length / Math.max(step, 0.01)));
  const points: Xy[] = [];
  for (let index = 0; index <= count; index += 1) {
    const t = index / count;
    const side = index % 2 === 0 ? -0.5 : 0.5;
    points.push({
      x: a.x + (b.x - a.x) * t + across.x * side,
      y: a.y + (b.y - a.y) * t + across.y * side,
    });
  }
  return points;
}

export const TEXT_MARKUP_MAX_QUADS = 32;
export const TEXT_MARKUP_MAX_TEXT = 16_000;

export type PctRect = { left: number; top: number; right: number; bottom: number };

export function quadFromRect(rect: PctRect): TextMarkupQuad {
  return [
    { xPct: rect.left, yPct: rect.top },
    { xPct: rect.right, yPct: rect.top },
    { xPct: rect.left, yPct: rect.bottom },
    { xPct: rect.right, yPct: rect.bottom },
  ];
}

export function rectFromQuad(quad: TextMarkupQuad): PctRect {
  return { left: quad[0].xPct, top: quad[0].yPct, right: quad[1].xPct, bottom: quad[2].yPct };
}

function validUnit(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

function validPoint(value: unknown): value is TextMarkupPoint {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  const point = value as Record<string, unknown>;
  return keys.length === 2 && validUnit(point.xPct) && validUnit(point.yPct);
}

/** A checked copy, or null when the database would refuse it. */
export function normalizeTextMarkup(value: unknown): TextMarkup | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some((key) => key !== "kind" && key !== "text" && key !== "quads")) return null;
  if (!(TEXT_MARKUP_KINDS as readonly unknown[]).includes(raw.kind)) return null;
  if (typeof raw.text !== "string" || raw.text.length > TEXT_MARKUP_MAX_TEXT) return null;
  if (!Array.isArray(raw.quads) || raw.quads.length < 1 || raw.quads.length > TEXT_MARKUP_MAX_QUADS) return null;
  const quads: TextMarkupQuad[] = [];
  for (const quad of raw.quads) {
    if (!Array.isArray(quad) || quad.length !== 4 || !quad.every(validPoint)) return null;
    const [tl, tr, bl, br] = quad as TextMarkupQuad;
    if (
      tl.xPct >= tr.xPct ||
      tl.yPct >= bl.yPct ||
      tl.xPct !== bl.xPct ||
      tr.xPct !== br.xPct ||
      tl.yPct !== tr.yPct ||
      bl.yPct !== br.yPct
    ) {
      return null;
    }
    quads.push([{ ...tl }, { ...tr }, { ...bl }, { ...br }]);
  }
  return { kind: raw.kind as TextMarkupKind, text: raw.text, quads };
}

/**
 * Join boxes on the same line into one, and keep at most the quad limit by
 * joining the closest lines last. Input and output are page fractions.
 */
export function mergeLineRects(rects: ReadonlyArray<PctRect>): PctRect[] {
  const sorted = rects
    .filter((rect) => rect.right > rect.left && rect.bottom > rect.top)
    .map((rect) => ({ ...rect }))
    .sort((a, b) => a.top - b.top || a.left - b.left);
  const lines: PctRect[] = [];
  for (const rect of sorted) {
    const height = rect.bottom - rect.top;
    const line = lines.find((candidate) => {
      const overlap = Math.min(candidate.bottom, rect.bottom) - Math.max(candidate.top, rect.top);
      const gap = Math.max(candidate.left, rect.left) - Math.min(candidate.right, rect.right);
      return overlap > 0.5 * Math.min(height, candidate.bottom - candidate.top) && gap < 2 * height;
    });
    if (line) {
      line.left = Math.min(line.left, rect.left);
      line.right = Math.max(line.right, rect.right);
      line.top = Math.min(line.top, rect.top);
      line.bottom = Math.max(line.bottom, rect.bottom);
    } else {
      lines.push(rect);
    }
  }
  while (lines.length > TEXT_MARKUP_MAX_QUADS) {
    // Fold the last two lines together; a very long pick stays one mark.
    const last = lines.pop()!;
    const prev = lines[lines.length - 1]!;
    prev.left = Math.min(prev.left, last.left);
    prev.right = Math.max(prev.right, last.right);
    prev.top = Math.min(prev.top, last.top);
    prev.bottom = Math.max(prev.bottom, last.bottom);
  }
  return lines.map((line) => ({
    left: Math.max(0, line.left),
    top: Math.max(0, line.top),
    right: Math.min(1, line.right),
    bottom: Math.min(1, line.bottom),
  }));
}

export const TEXT_HIGHLIGHT_OPACITY = 0.4;

/** The saved mark: its quads, plus their outer box as the stroke's outline. */
export function textHighlightStroke(
  pick: { text: string; rects: PctRect[] },
  color: string,
  kind: TextMarkupKind = "highlight",
  opacity?: number,
) {
  const left = Math.min(...pick.rects.map((rect) => rect.left));
  const top = Math.min(...pick.rects.map((rect) => rect.top));
  const right = Math.max(...pick.rects.map((rect) => rect.right));
  const bottom = Math.max(...pick.rects.map((rect) => rect.bottom));
  const points = [
    { xPct: left, yPct: top },
    { xPct: right, yPct: top },
    { xPct: right, yPct: bottom },
    { xPct: left, yPct: bottom },
    { xPct: left, yPct: top },
  ];
  const resolvedOpacity =
    kind === "highlight"
      ? typeof opacity === "number" && Number.isFinite(opacity) && opacity >= 0.1 && opacity <= 1
        ? opacity
        : TEXT_HIGHLIGHT_OPACITY
      : 1;
  return {
    points,
    geometry: { type: "centerline" as const, segments: [points] },
    color,
    // Lines are drawn solid; only the highlight band is see-through.
    opacity: resolvedOpacity,
    widthPx: 1,
    textMarkup: {
      kind,
      text: pick.text.slice(0, 16_000),
      quads: pick.rects.map(quadFromRect),
    },
  };
}
