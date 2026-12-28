import { buildTextMarkupRenderSpec, screenHighlightOpacity } from "../vendor/survey-viewer/src/utils/textMarkupRenderSpec";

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
/** What a saved text mark can be: also part of a page marked for redaction (Redact area). */
export const SAVED_TEXT_MARKUP_KINDS = [...TEXT_MARKUP_KINDS, "redact"] as const;
export type SavedTextMarkupKind = (typeof SAVED_TEXT_MARKUP_KINDS)[number];
export type TextMarkup = {
  kind: SavedTextMarkupKind;
  text: string;
  quads: TextMarkupQuad[];
  /** Survey's Blend "Solid": highlights that cross stay one strength. Absent = "See-through". */
  overlapMode?: "uniform";
};
/** What a drag over the words does: puts a mark on them, takes theirs off, or redacts them. */
export type TextDragKind = SavedTextMarkupKind | "remove";
/** A pending redaction's outline, as Survey draws it: colour, and width in points. */
export const REDACTION_OUTLINE = { color: "#d0021b", widthPt: 1.2 } as const;

/**
 * Which way marked words read, in quarter turns clockwise of level: 270 reads up the side of the page.
 * A mark on words keeps it as its `rotationDeg`. Its boxes stay upright, so nothing is turned by it:
 * it says which side of a box is under the words.
 */
export type TextTurn = 0 | 90 | 180 | 270;

export function textTurnOf(stroke: { rotationDeg?: number }): TextTurn {
  const turn = stroke.rotationDeg;
  return turn === 90 || turn === 180 || turn === 270 ? turn : 0;
}

/** How far the box round a mark is turned: never for one on words. */
export function boxTurnOf(stroke: { rotationDeg?: number; textMarkup?: unknown }): number {
  return stroke.textMarkup ? 0 : stroke.rotationDeg ?? 0;
}

/** The turn nearest to the way (dx, dy) points, y running down the page. */
export function turnToward(dx: number, dy: number): TextTurn {
  if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 180 : 0;
  return dy > 0 ? 90 : 270;
}

/** What the annotation is called inside a PDF. */
export function textMarkupSubtype(kind: SavedTextMarkupKind | undefined) {
  switch (kind) {
    case "underline":
      return "Underline";
    case "strikeout":
      return "StrikeOut";
    case "squiggly":
      return "Squiggly";
    case "redact":
      return "Redact";
    default:
      return "Highlight";
  }
}

type Corner = readonly [number, number];

/** Where a text mark's words sit, in any units whose y runs down the page. */
export type TextMarkupBox = { left: number; top: number; width: number; height: number };
export type TextMarkupDrawing = {
  /** One shape or line per box. */
  runs: { x: number; y: number }[][];
  /** Its width when it is a line, or null when the shape is filled. */
  lineWidth: number | null;
  closed: boolean;
};

/**
 * What to draw for a text mark, by Survey's own rules (textMarkupRenderSpec.js):
 * a highlight reaches a little past its words, and lines are 1.2 pt whatever
 * the size of the words. `unit` is the length of one point in the boxes' units.
 */
export function textMarkupDrawing(
  kind: SavedTextMarkupKind,
  boxes: readonly TextMarkupBox[],
  unit: number,
  turn: TextTurn = 0,
): TextMarkupDrawing {
  const quads = boxes.map(({ left, top, width, height }) => {
    const [x1, x2, y1, y2] = [left / unit, (left + width) / unit, top / unit, (top + height) / unit];
    // The corners from the words' own top left round, whichever way they read.
    const ring = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]] as const;
    const [tl, tr, br, bl] = [0, 1, 2, 3].map((index) => ring[(index + turn / 90) % 4]!) as [Corner, Corner, Corner, Corner];
    return { x1: tl[0], y1: tl[1], x2: tr[0], y2: tr[1], x3: bl[0], y3: bl[1], x4: br[0], y4: br[1] };
  });
  const spec = buildTextMarkupRenderSpec({ data: { type: "text-markup", markupType: kind, quads } });
  if (!spec) return { runs: [], lineWidth: null, closed: false };
  return {
    runs: spec.runs.map((run) => run.map(([x, y]) => ({ x: x * unit, y: y * unit }))),
    lineWidth: spec.mode === "stroke" || spec.stroke ? (spec.strokeWidth ?? 0) * unit : null,
    closed: spec.closed,
  };
}

/** The highlights with Blend set to Solid, joined by paint: each paint is laid once. */
export function solidHighlightGroups(
  marks: readonly { color: string; opacity: number; textMarkup?: TextMarkup }[],
): { color: string; opacity: number; quads: TextMarkupQuad[] }[] {
  const groups = new Map<string, { color: string; opacity: number; quads: TextMarkupQuad[] }>();
  for (const { color, opacity, textMarkup } of marks) {
    if (textMarkup?.kind !== "highlight" || textMarkup.overlapMode !== "uniform") continue;
    const key = `${color.toLowerCase()}:${opacity}`;
    const group = groups.get(key) ?? { color, opacity, quads: [] };
    group.quads.push(...textMarkup.quads);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export function textMarkupPathData({ runs, closed }: Pick<TextMarkupDrawing, "runs" | "closed">): string {
  return runs
    .map((run) => `M ${run.map(({ x, y }) => `${x} ${y}`).join(" L ")}${closed ? " Z" : ""}`)
    .join(" ");
}

export const TEXT_MARKUP_MAX_QUADS = 32;
export const TEXT_MARKUP_MAX_TEXT = 16_000;

export type PctRect = { left: number; top: number; right: number; bottom: number };

/** A box on the page turned with the page about it. By `360 - turn`, words that read at `turn` come level. */
export function turnRect(rect: PctRect, turn: number): PctRect {
  const { left, top, right, bottom } = rect;
  switch (turn % 360) {
    case 90: return { left: 1 - bottom, top: left, right: 1 - top, bottom: right };
    case 180: return { left: 1 - right, top: 1 - bottom, right: 1 - left, bottom: 1 - top };
    case 270: return { left: top, top: 1 - right, right: bottom, bottom: 1 - left };
    default: return rect;
  }
}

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

/** The mark's boxes on a page drawn `width` by `height`. */
export function textMarkupBoxes(quads: readonly TextMarkupQuad[], width: number, height: number): TextMarkupBox[] {
  return quads.map((quad) => {
    const { left, top, right, bottom } = rectFromQuad(quad);
    return {
      left: left * width,
      top: top * height,
      width: Math.max(1, (right - left) * width),
      height: Math.max(1, (bottom - top) * height),
    };
  });
}

/** A highlight on screen stops at half strength, so its words always read. */
export { screenHighlightOpacity };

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
  if (Object.keys(raw).some((key) => !["kind", "text", "quads", "overlapMode"].includes(key))) return null;
  if (!(SAVED_TEXT_MARKUP_KINDS as readonly unknown[]).includes(raw.kind)) return null;
  if (raw.overlapMode !== undefined && (raw.overlapMode !== "uniform" || raw.kind !== "highlight")) return null;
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
  return {
    kind: raw.kind as SavedTextMarkupKind,
    text: raw.text,
    quads,
    ...(raw.overlapMode ? { overlapMode: "uniform" as const } : {}),
  };
}

/**
 * Join boxes on the same line into one, and keep at most the quad limit by
 * joining the closest lines last. Input and output are page fractions.
 * `turn` is the way the words read, so lines are told apart along them.
 */
export function mergeLineRects(rects: ReadonlyArray<PctRect>, turn: TextTurn = 0): PctRect[] {
  if (turn) return mergeLineRects(rects.map((rect) => turnRect(rect, 360 - turn))).map((rect) => turnRect(rect, turn));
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
  pick: { text: string; rects: PctRect[]; turn?: TextTurn },
  color: string,
  kind: SavedTextMarkupKind = "highlight",
  opacity?: number,
  overlapMode?: TextMarkup["overlapMode"],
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
    typeof opacity === "number" && opacity >= 0.05 && opacity <= 1
      ? opacity
      : kind === "highlight" ? TEXT_HIGHLIGHT_OPACITY : 1;
  return {
    points,
    geometry: { type: "centerline" as const, segments: [points] },
    color,
    opacity: resolvedOpacity,
    widthPx: 1,
    ...(pick.turn && kind !== "redact" ? { rotationDeg: pick.turn } : {}),
    textMarkup: {
      kind,
      text: pick.text.slice(0, 16_000),
      quads: pick.rects.map(quadFromRect),
      ...(overlapMode && kind === "highlight" ? { overlapMode } : {}),
    },
  };
}
