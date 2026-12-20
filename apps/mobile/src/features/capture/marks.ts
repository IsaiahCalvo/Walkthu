import { markupBands } from "./markupBands";
import type { AnnotationMeasure } from "../../../../web/src/lib/measure/measure-scale";
import { annotationDefaults } from "@walkthrough/shared";
import { markLines, type LineShape } from "./markLines";
import type { TextFormat } from "../../../../web/src/lib/text-format";
import { alignedLineStart, nativeTextLook, verticalShift } from "./textStyle";

export type MarkPoint = { xPct: number; yPct: number };
export type DrawTool = "pen" | "highlighter" | "rectangle" | "ellipse" | "cloud" | "polygon" | "polyline" | "text" | "line" | "arrow" | "callout" | "eraser";
type FrameFormat = {
  borderColor?: string;
  borderOpacity?: number;
  borderWidth?: number;
  fillColor?: string;
  fillOpacity?: number;
  lineStyle?: "solid" | "dashed" | "dotted" | "longDash" | "dashDot" | "cloud";
};
export type MarkStroke = {
  textMarkup?: unknown;
  measure?: AnnotationMeasure;
  pageScale?: unknown; // Legacy page records vary. Validate before using.
  points: MarkPoint[];
  color: string;
  widthPx: number;
  opacity: number;
  rotationDeg?: number;
  stackOrder?: number;
  locked?: boolean;
  lineStyle?: FrameFormat["lineStyle"];
  shape?: LineShape | {
    kind: "rect" | "ellipse" | "polygon";
    fillColor?: string;
    fillOpacity?: number;
  };
  text?: { kind: "text" | "callout"; value: string; fontSizePx: number; format?: TextFormat };
  geometry?: { type: "centerline"; segments: MarkPoint[][] };
};

export type PlanMark = {
  updated_at?: string;
  kind?: "pen" | "highlighter";
  id: string;
  walkthrough_id: string;
  floor_id: string;
  page_index: number;
  version: number;
  deleted_at: string | null;
  stroke: MarkStroke;
};

export function markPoint(x: number, y: number): MarkPoint {
  "worklet";
  return { xPct: Math.max(0, Math.min(1, x)), yPct: Math.max(0, Math.min(1, y)) };
}

export function makeStroke(tool: Exclude<DrawTool, "eraser">, path: MarkPoint[], value = "", pageWidth = 0): MarkStroke {
  const first = path[0]!;
  const last = path[path.length - 1]!;
  const stroke = { points: path, geometry: { type: "centerline" as const, segments: [path] }, ...annotationDefaults.shape };
  if (tool === "pen") return { ...stroke, ...annotationDefaults.pen };
  if (tool === "highlighter") return { ...stroke, ...annotationDefaults.highlighter };
  if (tool === "polygon" || tool === "polyline") {
    const close = tool === "polygon" && (first.xPct !== last.xPct || first.yPct !== last.yPct);
    const points = close ? [...path, first] : path;
    return { ...stroke, points, geometry: { type: "centerline", segments: [points] }, shape: { kind: tool } };
  }
  if (tool === "cloud") {
    return { ...makeStroke("rectangle", path), lineStyle: "cloud", ...annotationDefaults.cloud };
  }
  if (tool === "rectangle" || tool === "ellipse") {
    // Match web shapeDraftStroke. Saving the closed path also lets older
    // phones display the mark without understanding its shape metadata.
    const left = Math.min(first.xPct, last.xPct), right = Math.max(first.xPct, last.xPct);
    const top = Math.min(first.yPct, last.yPct), bottom = Math.max(first.yPct, last.yPct);
    const corner = (x: number, y: number) =>
      markPoint(Math.round(x * 10_000) / 10_000, Math.round(y * 10_000) / 10_000);
    const points = tool === "rectangle"
      ? [corner(left, top), corner(right, top), corner(right, bottom), corner(left, bottom)]
      : Array.from({ length: 32 }, (_, i) => {
          const angle = i * Math.PI / 16;
          return corner(
            (left + right + (right - left) * Math.cos(angle)) / 2,
            (top + bottom + (bottom - top) * Math.sin(angle)) / 2,
          );
        });
    points.push(points[0]!);
    return { ...stroke, points, geometry: { type: "centerline", segments: [points] },
      shape: { kind: tool === "rectangle" ? "rect" : "ellipse" } };
  }
  if (tool === "line" || tool === "arrow") return { ...stroke, points: [first, last], geometry: { type: "centerline", segments: [[first, last]] }, shape: tool === "arrow" ? { kind: tool, arrowheadStyle: "vShape" } : { kind: tool } };
  // Web's defaultTextBoxWidthPct, in unzoomed page points.
  const width = pageWidth > 0 ? Math.min(0.42, Math.max(120 / pageWidth, 0.22)) : 0.18;
  if (tool === "text") {
    const left = Math.min(first.xPct, 1 - width), top = Math.min(first.yPct, 0.94);
    const origin = markPoint(left, top);
    const points = [origin, markPoint(left + width, top), markPoint(left + width, top + 0.06), markPoint(left, top + 0.06), origin];
    return { ...stroke, points, geometry: { type: "centerline", segments: [points] },
      color: annotationDefaults.text.color, text: { kind: "text", value, fontSizePx: annotationDefaults.text.fontSizePx } };
  }
  // Store the tip outside the label, including when the web viewer opens
  // this mark without running the phone's text fitting.
  const gap = 0.08;
  const tapX = first.xPct + gap + width <= 1
    ? first.xPct + gap
    : first.xPct - width - gap;
  const dragged = markPoint(Math.min(last.xPct, 1 - width), Math.min(last.yPct, 0.94));
  // Even a long drag can move the box back over the tip when it hits the
  // page edge. Use the tap placement only if the final box covers the tip.
  const coversTip = first.xPct >= dragged.xPct - Number.EPSILON && first.xPct <= dragged.xPct + width + Number.EPSILON &&
    first.yPct >= dragged.yPct - Number.EPSILON && first.yPct <= dragged.yPct + 0.06 + Number.EPSILON;
  const origin = coversTip ? markPoint(tapX, Math.min(first.yPct - 0.05, 0.94)) : dragged;
  const right = origin.xPct + width;
  const bottom = origin.yPct + 0.06;
  const points = [origin, markPoint(right, origin.yPct), markPoint(right, bottom), markPoint(origin.xPct, bottom), origin];
  // A vertical leader must attach above or below the box. A side anchor
  // would put the knee inside the frame and hide it on web.
  const vertical = first.xPct >= origin.xPct && first.xPct <= right;
  const anchor = vertical
    ? markPoint(first.xPct, first.yPct < origin.yPct ? origin.yPct : bottom)
    : markPoint(first.xPct < origin.xPct ? origin.xPct : right, origin.yPct + 0.03);
  const knee = markPoint((first.xPct + anchor.xPct) / 2, vertical ? (first.yPct + anchor.yPct) / 2 : anchor.yPct);
  return {
    ...stroke,
    points,
    text: { kind: "callout", value, fontSizePx: 16 },
    geometry: { type: "centerline", segments: [points, [first, knee, anchor]] },
  };
}

export function markFill({ shape }: MarkStroke) {
  if (!shape || !("fillColor" in shape) || !shape.fillColor || transparentColor(shape.fillColor) || shape.fillOpacity === 0) return null;
  return { fill: shape.fillColor, fillOpacity: shape.fillOpacity ?? 1 };
}

export function lineDashes(dash: MarkStroke["lineStyle"], width: number) {
  const pattern = dash === "dashed" ? [4, 2.5] : dash === "dotted" ? [0, 2.2] :
    dash === "longDash" ? [6.5, 3] : dash === "dashDot" ? [5.5, 2, 0.6, 2] : undefined;
  return pattern?.map((value) => value * width);
}

export function transparentColor(color: string) {
  return color === "transparent" || color === "none" || /^#(?:[a-f\d]{3}0|[a-f\d]{6}00)$/i.test(color);
}

// Walkthru web's textBoxFrame defaults. A callout stores the five-point box
// first and its leader separately. Plain text has no default frame.
export function calloutFrame(stroke: MarkStroke) {
  if (stroke.text?.kind !== "callout") return null;
  const ring = stroke.geometry?.segments?.[0] ?? stroke.points;
  if (ring.length !== 5) return null;
  const format = stroke.text.format;
  const color = format?.borderColor ?? stroke.color;
  const opacity = format?.borderOpacity ?? 1;
  const width = format?.borderWidth ?? 1;
  return {
    ring,
    fill: format?.fillColor && transparentColor(format.fillColor) ? "none" : format?.fillColor ?? "#ffffff",
    fillOpacity: format?.fillColor ? format.fillOpacity ?? 1 : 0.92,
    border: opacity > 0 && width > 0 && !transparentColor(color)
      ? { color, opacity, width, dashArray: lineDashes(format?.lineStyle, width) }
      : null,
  };
}

// Screen-space radii. The controls and pins show twice these values, as
// Survey's eraser does. Include its default 20 alongside the preset stops.
export const eraserRadii = [0.5, 2, 4, 6, 8, 10, 12, 16, 24, 32, 40, 50] as const;
export type EraserRadius = typeof eraserRadii[number];
/** The plan engine's eraser: "entire" takes a whole mark, "partial" cuts it (Survey's Full | Partial). */
export type EraserMode = "entire" | "partial";
export const MAX_MARK_POINTS = 2000;

type TextRun = { text: string; width: number };

// Before the native text layout event arrives, keep even an unbroken tag
// inside the box. The native line breaks replace these provisional rows.
function provisionalRows(value: string, size: number, maxWidth: number, share: (ch: string) => number) {
  const advance = (ch: string) => size * share(ch);
  const length = (word: string) => Array.from(word).reduce((sum, ch) => sum + advance(ch), 0);
  const lines: TextRun[] = [];
  for (const paragraph of value.split(/\r\n?|\n/)) {
    let text = "", width = 0;
    const flush = () => {
      lines.push({ text, width });
      text = "";
      width = 0;
    };
    for (const word of paragraph.match(/\s+|\S+/g) ?? []) {
      if (text && width + length(word) > maxWidth) flush();
      if (!text && !word.trim()) continue;
      for (const ch of word) {
        if (text && width + advance(ch) > maxWidth) flush();
        text += ch;
        width += advance(ch);
      }
    }
    flush();
  }
  return lines;
}

function fitText(stroke: MarkStroke, width: number, height: number, key: string,
  measured?: { rows: readonly TextRun[]; size: number }) {
  const ring = stroke.geometry?.segments?.[0] ?? stroke.points;
  const [origin, edge, , bottom] = ring;
  if (!stroke.text || !origin || !(width > 0 && height > 0)) return null;
  const { fontSizePx, value, kind, format } = stroke.text;
  const look = nativeTextLook(format);
  const left = origin.xPct * width, top = origin.yPct * height;
  const angle = stroke.rotationDeg ?? (edge ? Math.atan2(edge.yPct * height - top, edge.xPct * width - left) * 180 / Math.PI : 0);
  const radians = angle * Math.PI / 180;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  const distance = (p: MarkPoint) => Math.hypot(p.xPct * width - left, p.yPct * height - top);
  const boxWidth = edge ? distance(edge) : width - left;
  const boxHeight = bottom ? distance(bottom) : 0;
  const callout = kind === "callout";
  // A rotated box consumes space on both axes. Keep the saved font size
  // unless the wrapped note would be taller than the entire sheet.
  const maxHeight = Math.max(boxHeight, Math.min(
    Math.abs(sin) > 1e-6 ? (width - boxWidth * Math.abs(cos)) / Math.abs(sin) : Infinity,
    Math.abs(cos) > 1e-6 ? (height - boxWidth * Math.abs(sin)) / Math.abs(cos) : Infinity,
  ));
  const pad = callout ? Math.min(6, boxWidth * 0.1, maxHeight * 0.1) : 0;
  const inner = Math.max(1, boxWidth - 2 * pad - (callout ? 2 : 0));
  const available = maxHeight - 2 * pad;
  let size = measured?.size ?? Math.min(fontSizePx, inner);
  let rows = measured?.rows ?? provisionalRows(value, size, inner, look.advance);
  if (available > 0 && rows.length * size * 1.2 > available) {
    if (!measured) {
      let low = 0, high = size;
      for (let i = 0; i < 8; i++) {
        const test = (low + high) / 2;
        const candidate = provisionalRows(value, test, inner, look.advance);
        if (candidate.length * test * 1.2 > available) high = test;
        else {
          low = test;
          rows = candidate;
          size = test;
        }
      }
    }
  }
  // A native font can add a row or a wide glyph to a narrow imported box.
  const widest = rows.reduce((length, row) => Math.max(length, row.width), 0);
  const ratio = available > 0 ? Math.min(1, available / (rows.length * size * 1.2), inner / widest) : 1;
  if (ratio < 1) {
    size *= ratio;
    rows = rows.map((row) => ({ ...row, width: row.width * ratio }));
  }
  const fittedHeight = Math.max(boxHeight, rows.length * size * 1.2 + 2 * pad);

  // Work in the box's local axes. Web already stores the rotated corner
  // coordinates, so the frame must not be rotated a second time.
  const corners = [[0, 0], [boxWidth, 0], [boxWidth, fittedHeight], [0, fittedHeight], [0, 0]] as const;
  const xs = corners.map(([u, v]) => left + u * cos - v * sin);
  const ys = corners.map(([u, v]) => top + u * sin + v * cos);
  const shift = (values: number[], limit: number) =>
    Math.max(-Math.min(...values), Math.min(0, limit - Math.max(...values)));
  const grow = ring.length === 5 && fittedHeight > boxHeight + 0.01;
  let moveX = grow ? shift(xs, width) : 0, moveY = grow ? shift(ys, height) : 0;
  const leaders = stroke.geometry?.segments?.slice(1) ?? [];
  const tip = leaders[0]?.[0];
  const local = (point: MarkPoint) => {
    const dx = point.xPct * width - left - moveX, dy = point.yPct * height - top - moveY;
    return { u: dx * cos + dy * sin, v: dy * cos - dx * sin };
  };
  const inside = (point: MarkPoint) => {
    const { u, v } = local(point);
    return u >= 0 && u <= boxWidth && v >= 0 && v <= fittedHeight;
  };
  const covered = callout && tip && inside(tip);
  if (covered) {
    // A note that grows up from the page edge can swallow its own tip.
    // Slide along the nearest local axis with enough room for a landing.
    const { u, v } = local(tip);
    const options = [24, 8, 1].flatMap((gap) => [
      { dx: (u + gap) * cos, dy: (u + gap) * sin },
      { dx: (u - boxWidth - gap) * cos, dy: (u - boxWidth - gap) * sin },
      { dx: -(v + gap) * sin, dy: (v + gap) * cos },
      { dx: -(v - fittedHeight - gap) * sin, dy: (v - fittedHeight - gap) * cos },
    ].sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy)));
    const slide = options.find(({ dx, dy }) => xs.every((px) => px + moveX + dx >= 0 && px + moveX + dx <= width)
      && ys.every((py) => py + moveY + dy >= 0 && py + moveY + dy <= height));
    if (slide) {
      moveX += slide.dx;
      moveY += slide.dy;
    } else if (calloutFrame(stroke)?.fill !== "none") {
      leaders.length = 0;
    }
  }
  const x = left + moveX, y = top + moveY;
  const frame = grow || moveX || moveY ? xs.map((px, i) => ({ xPct: (px + moveX) / width, yPct: (ys[i]! + moveY) / height })) : ring;
  const anchor = leaders[0]?.[2];
  if (tip && anchor && (covered || inside(leaders[0]![1]!))) {
    const { u, v } = local(tip);
    const a = Math.max(0, Math.min(boxWidth, u));
    const b = Math.max(0, Math.min(fittedHeight, v));
    const end = { xPct: (x + a * cos - b * sin) / width, yPct: (y + a * sin + b * cos) / height };
    leaders[0] = [tip, markPoint((tip.xPct + end.xPct) / 2, (tip.yPct + end.yPct) / 2), end];
  } else if (grow && anchor && boxHeight > 0) {
    const along = (anchor.yPct * height - top) * cos - (anchor.xPct * width - left) * sin;
    const delta = (fittedHeight - boxHeight) * Math.max(0, Math.min(1, along / boxHeight));
    leaders[0] = [leaders[0]![0]!, leaders[0]![1]!, {
      xPct: anchor.xPct + (moveX - delta * sin) / width,
      yPct: anchor.yPct + (moveY + delta * cos) / height,
    }];
  }
  // The web's verticalAlign: the words sit at the top, middle or bottom of a
  // box taller than they are.
  const drop = verticalShift(look.vertical, fittedHeight - 2 * pad - rows.length * size * 1.2);
  const lines = rows.map(({ text, width: length }, index) => ({
    text: text.replace(/[\r\n]+$/, ""), index, baseline: y + pad + drop + size * (1 + index * 1.2), width: length,
  })).filter((line) => line.text.trim());
  return { key, width, height, x, y, angle, size, pad, inner, frame, leaders, lines, look, pending: !measured };
}

type TextLayout = NonNullable<ReturnType<typeof fitText>>;
const layouts = new WeakMap<MarkStroke, TextLayout>();

export function markTextLayout(stroke: MarkStroke, width: number, height: number) {
  if (!stroke.text) return null;
  // Dividing out a pinch can leave tiny floating-point differences.
  const key = JSON.stringify([width.toFixed(4), height.toFixed(4), stroke.rotationDeg,
    stroke.geometry?.segments ?? stroke.points, stroke.text]);
  const existing = layouts.get(stroke);
  if (existing?.key === key) return existing;
  const layout = fitText(stroke, width, height, key);
  if (layout) layouts.set(stroke, layout);
  return layout;
}

export function acceptMarkLines(stroke: MarkStroke, layout: TextLayout, rows: readonly TextRun[]) {
  if (!layout.pending || layouts.get(stroke) !== layout || !stroke.text || rows.length === 0) return false;
  if (rows.some((row) => !Number.isFinite(row.width) || row.width < 0)) return false;
  // Ignore incomplete native events. Never drop a word from the drawing.
  if (rows.map((row) => row.text).join("").replace(/\s/g, "") !== stroke.text.value.replace(/\s/g, "")) return false;
  const next = fitText(stroke, layout.width, layout.height, layout.key, { rows, size: layout.size });
  if (!next) return false;
  layouts.set(stroke, next);
  return true;
}

// SVG reports the axis-aligned bounds after rotation. The callback owns
// only this line, so a late measurement cannot overwrite a newer layout.
export function measureMarkLine(layout: TextLayout, line: TextRun, width: number, height: number) {
  if (!(width > 0 && height > 0)) return;
  const radians = layout.angle * Math.PI / 180;
  const x = Math.abs(Math.cos(radians));
  const y = Math.abs(Math.sin(radians));
  const length = x >= y ? (width - y * layout.size) / x : (height - x * layout.size) / y;
  if (Number.isFinite(length) && length > 0) line.width = length;
}

/** Where a line starts along the box's own x axis, from the box's left edge (its alignment). */
export function lineStart(layout: TextLayout, line: TextRun) {
  return layout.pad + alignedLineStart(layout.look.align, layout.inner, line.width);
}

/** The native SVG anchor that draws a line at its alignment without waiting for its measured width. */
export function lineAnchor(layout: TextLayout): { x: number; textAnchor: "start" | "middle" | "end" } {
  const { align } = layout.look;
  const x = layout.x + layout.pad;
  return align === "center" ? { x: x + layout.inner / 2, textAnchor: "middle" }
    : align === "right" ? { x: x + layout.inner, textAnchor: "end" } : { x, textAnchor: "start" };
}

/**
 * The underline and strike rules under and through each line, in the box's
 * own axes before rotation, as the web's text-decoration draws them.
 */
export function textDecorations(layout: TextLayout) {
  const { underline, strike } = layout.look;
  if (!underline && !strike) return [];
  const thickness = Math.max(0.5, layout.size / 15);
  return layout.lines.flatMap((line) => {
    const x1 = layout.x + lineStart(layout, line), x2 = x1 + line.width;
    return [
      ...(underline ? [{ x1, x2, y: line.baseline + layout.size * 0.12, thickness, index: line.index, kind: "underline" as const }] : []),
      ...(strike ? [{ x1, x2, y: line.baseline - layout.size * 0.3, thickness, index: line.index, kind: "strike" as const }] : []),
    ];
  });
}

// Only the visible lines are filled targets. The saved box may be much
// larger than its words, or have no visible frame or leader at all.
export function textHitRings(layout: TextLayout, first?: MarkPoint) {
  const { x, y, angle, lines, size, width, height } = layout;
  const radians = angle * Math.PI / 180;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  const project = (dx: number, dy: number) => ({
    xPct: (x + dx * cos - dy * sin) / width,
    yPct: (y + dx * sin + dy * cos) / height,
  });
  const dx = first ? first.xPct * width - x : 0, dy = first ? first.yPct * height - y : 0;
  const localX = dx * cos + dy * sin, localY = dy * cos - dx * sin;
  const rings: MarkPoint[][] = [];
  for (const line of lines) {
    const { baseline, width: length } = line;
    const top = baseline - y - size, bottom = baseline - y + size * 0.2;
    const begin = lineStart(layout, line);
    if (first && localX >= begin && localX <= begin + length && localY >= top && localY <= bottom) return null;
    const start = project(begin, top);
    rings.push([start, project(begin + length, top), project(begin + length, bottom), project(begin, bottom), start]);
  }
  return rings;
}

// A quick swipe can deliver only down and up. Don't bridge over samples
// dropped after reaching the limit, which could erase unrelated marks.
export function finishEraserPath(path: MarkPoint[], up: MarkPoint | null) {
  const last = path[path.length - 1];
  if (!last || !up || path.length >= MAX_MARK_POINTS ||
      (last.xPct === up.xPct && last.yPct === up.yPct)) return path;
  return [...path, up];
}

function nearSegment(x: number, y: number, dx: number, dy: number, radius: number) {
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.min(1, Math.max(0, (x * dx + y * dy) / lengthSquared)) : 0;
  return (x - t * dx) ** 2 + (y - t * dy) ** 2 <= radius ** 2;
}

// Measure in screen points. Between pointer events the eraser sweeps a whole
// segment. A crossing hits even when all four endpoints are far apart.
function touches(a: MarkPoint, b: MarkPoint, c: MarkPoint, d: MarkPoint, width: number, height: number, radius: number) {
  const ax = a.xPct * width, ay = a.yPct * height;
  const bx = b.xPct * width, by = b.yPct * height;
  const cx = c.xPct * width, cy = c.yPct * height;
  const dx = d.xPct * width, dy = d.yPct * height;
  if (Math.min(ax, bx) > Math.max(cx, dx) + radius ||
      Math.min(cx, dx) > Math.max(ax, bx) + radius ||
      Math.min(ay, by) > Math.max(cy, dy) + radius ||
      Math.min(cy, dy) > Math.max(ay, by) + radius) return false;

  const abX = bx - ax, abY = by - ay;
  const cdX = dx - cx, cdY = dy - cy;
  const cross = abX * cdY - abY * cdX;
  if (cross !== 0) {
    const t = ((cx - ax) * cdY - (cy - ay) * cdX) / cross;
    const u = ((cx - ax) * abY - (cy - ay) * abX) / cross;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
  }
  // Otherwise the closest pair includes at least one endpoint. This also
  // covers parallel paths and a tap or mark made of a single point.
  return nearSegment(ax - cx, ay - cy, cdX, cdY, radius) || nearSegment(bx - cx, by - cy, cdX, cdY, radius) ||
    nearSegment(cx - ax, cy - ay, abX, abY, radius) || nearSegment(dx - ax, dy - ay, abX, abY, radius);
}

// Match SVG's nonzero fill. A swipe beginning inside a painted area may
// never cross an edge. Later crossings are covered by the segment test.
export function insideFill(point: MarkPoint, paths: MarkPoint[][]) {
  let winding = 0;
  for (const path of paths) {
    if (path.length < 3) continue;
    let a = path[path.length - 1]!;
    for (const b of path) {
      const side = (b.xPct - a.xPct) * (point.yPct - a.yPct) - (b.yPct - a.yPct) * (point.xPct - a.xPct);
      if (a.yPct <= point.yPct && b.yPct > point.yPct && side > 0) winding++;
      if (a.yPct > point.yPct && b.yPct <= point.yPct && side < 0) winding--;
      a = b;
    }
  }
  return winding !== 0;
}

function hitsRing(swipe: MarkPoint[], width: number, height: number, x: number, y: number, r: number, radius: number) {
  let previousX = swipe[0]!.xPct * width - x, previousY = swipe[0]!.yPct * height - y;
  for (const point of swipe) {
    const dx = point.xPct * width - x, dy = point.yPct * height - y;
    // Both ends inside the hollow center means the whole swipe segment misses.
    if ((Math.hypot(dx, dy) >= r - radius || Math.hypot(previousX, previousY) >= r - radius) &&
        nearSegment(-previousX, -previousY, dx - previousX, dy - previousY, r + radius)) return true;
    previousX = dx;
    previousY = dy;
  }
  return false;
}

export function eraserHitTest(swipe: MarkPoint[], width: number, height: number, zoom = 1, radius: EraserRadius = 12) {
  return markHitTest(swipe, width, height, zoom, "erase", radius);
}

export function markHitTest(swipe: MarkPoint[], width: number, height: number, zoom: number, mode: "erase" | "select", reach = 12) {
  // Discard distant parts of long strokes before comparing pairs of segments.
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const point of swipe) {
    left = Math.min(left, point.xPct * width);
    right = Math.max(right, point.xPct * width);
    top = Math.min(top, point.yPct * height);
    bottom = Math.max(bottom, point.yPct * height);
  }

  return (stroke: MarkStroke) => {
    if (!swipe[0] || (mode === "erase" && stroke.locked)) return false;
    const fill = markFill(stroke);
    const hiddenInk = stroke.opacity === 0 || transparentColor(stroke.color);
    if (!stroke.text && hiddenInk && !fill) return false;
    const radius = stroke.text || hiddenInk ? reach : Math.max(reach, stroke.widthPx * zoom / 2);
    const { paths, heads } = markLines(stroke, width / zoom, height / zoom);
    if (fill && insideFill(swipe[0], paths)) return true;
    let segments = paths;
    if (stroke.textMarkup) {
      const bands = markupBands(stroke.textMarkup, width / zoom, height / zoom);
      if (bands.some(b => !b.thickness && insideFill(swipe[0]!, [b.points]))) return true;
      segments = bands.map(b => b.points);
    } else if (stroke.text) {
      const layout = markTextLayout(stroke, width / zoom, height / zoom);
      if (!layout) return false;
      const lines = transparentColor(stroke.color) ? [] : textHitRings(layout, swipe[0]);
      // A swipe starting inside a line hits without crossing any edge.
      if (lines === null) return true;
      const frame = calloutFrame(stroke);
      segments = frame?.border || !hiddenInk ? [...layout.leaders, ...lines] : lines;
      const filled = mode === "select" && frame && frame.fill !== "none" && frame.fillOpacity > 0;
      if (filled && insideFill(swipe[0], [layout.frame])) return true;
      if (frame?.border || filled) segments.push(layout.frame);
    } else if (heads.length) {
      segments = [...paths];
      for (const { points, circle, closed, filled } of heads) {
        if (circle) {
          if (hitsRing(swipe, width, height, circle.cx * zoom, circle.cy * zoom, circle.r * zoom, radius)) return true;
          continue;
        }
        if (filled && insideFill(swipe[0], [points])) return true;
        segments.push(closed ? [...points, points[0]!] : points);
      }
    }
    for (const path of segments) {
      for (let i = path.length === 1 ? 0 : 1; i < path.length; i++) {
        const end = path[i]!;
        const start = path[i - 1] ?? end;
        if (Math.max(start.xPct, end.xPct) * width < left - radius || Math.min(start.xPct, end.xPct) * width > right + radius ||
            Math.max(start.yPct, end.yPct) * height < top - radius || Math.min(start.yPct, end.yPct) * height > bottom + radius) continue;
        for (let j = swipe.length === 1 ? 0 : 1; j < swipe.length; j++) {
          const point = swipe[j]!;
          if (touches(start, end, swipe[j - 1] ?? point, point, width, height, radius)) return true;
        }
      }
    }
    return false;
  };
}

export function hitMark(stroke: MarkStroke, at: MarkPoint, width: number, height: number) {
  return eraserHitTest([at], width, height)(stroke);
}
