import { cloudRing } from "@/lib/markup-geometry/cloud";
import { textTurnOf } from "@/lib/text-markup";
import { isClosedShape } from "@/lib/line-dash";
// Map Walkthrough's stored annotation shapes into the normalized
// ExportAnnotation model the adapters consume. This is the ONLY module that
// knows about AnnotationStroke's storage layout (freehand centerline, post-
// erase `outline` rings, `shape` marker) — the writer stays storage-agnostic.
//
// A stroke is classified in the same priority order the renderer uses:
//   1. shape marker present   → square / circle / line (via ../shape kind)
//   2. outline rings present  → filled polygon (post-erase cookie-cutter)
//   3. otherwise              → freehand ink
//
// Highlighter strokes (kind='highlighter') export as ink, not /Highlight:
// Walkthrough highlighter is freehand translucent ink over the plan, not a
// text-markup quad, so /Ink with a CA opacity is the faithful representation.

import { textLineHeight } from "@/lib/text-format";
import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { counterPinColor } from "@/lib/counter-marks";
import type { PctPoint } from "./coordinate-space";
import type { ExportAnnotation } from "./export-annotation";
import { UnsupportedPdfExportError } from "./errors";
import { visibleLineSegments } from "@/lib/markup-geometry/line-curve";
import { canHoldHatch } from "@/lib/markup-geometry/hatch";
import { strokeHatchShape } from "@/lib/markup-geometry/hatch-lines";

/** Minimal shape of a stored annotation row needed for export. */
export type ExportSourceAnnotation = {
  id: string;
  kind: "pen" | "highlighter";
  stroke: CanonicalAnnotationStroke;
  /** The plan it is on: a link says when it opens a page of another one. */
  floorId?: string;
};

function toPctPoints(
  points: ReadonlyArray<{ xPct: number; yPct: number }>,
): PctPoint[] {
  return points
    .filter(
      (p) =>
        p &&
        Number.isFinite(p.xPct) &&
        Number.isFinite(p.yPct),
    )
    .map((p) => ({ xPct: p.xPct, yPct: p.yPct }));
}

function signedArea(ring: readonly PctPoint[]): number {
  return ring.reduce((sum, a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    return sum + a.xPct * b.yPct - b.xPct * a.yPct;
  }, 0);
}

/**
 * A PDF polygon has one ring. Each hole is joined to it by a bridge of no
 * width, walked there and back, and runs the other way round, so a plain
 * fill leaves it empty.
 */
function cutHoles(outer: PctPoint[], holes: PctPoint[][]): PctPoint[] {
  let ring = outer;
  for (const hole of holes) {
    if (ring.length < 3 || hole.length < 3) continue;
    const inner = signedArea(hole) * signedArea(outer) > 0 ? [...hole].reverse() : hole;
    let best = { distance: Infinity, at: 0, from: 0 };
    ring.forEach((a, at) =>
      inner.forEach((b, from) => {
        const distance = (a.xPct - b.xPct) ** 2 + (a.yPct - b.yPct) ** 2;
        if (distance < best.distance) best = { distance, at, from };
      }),
    );
    ring = [
      ...ring.slice(0, best.at + 1),
      ...inner.slice(best.from),
      ...inner.slice(0, best.from + 1),
      ...ring.slice(best.at),
    ];
  }
  return ring;
}

const DOT_LENGTH_PCT = 1e-6;

function dotPath(point: PctPoint): PctPoint[] {
  const step = point.xPct > 0.5 ? -DOT_LENGTH_PCT : DOT_LENGTH_PCT;
  return [point, { xPct: point.xPct + step, yPct: point.yPct }];
}

function mapShape(
  source: ExportSourceAnnotation,
  shapeKind: NonNullable<CanonicalAnnotationStroke["shape"]>["kind"],
): ExportAnnotation[] {
  if (source.stroke.geometry.type !== "centerline") return [];
  const color = source.stroke.color;
  const strokeWidthPx = source.stroke.widthPx;
  const opacity = source.stroke.opacity;
  const rawLineStyle = source.stroke.lineStyle;
  const lineStyle = rawLineStyle === "cloud" ? undefined : rawLineStyle;
  const shape = source.stroke.shape;
  const heads =
    shape?.arrowheadStyle || shape?.startArrowheadStyle
      ? {
          ...(shape.startArrowheadStyle ? { start: shape.startArrowheadStyle } : {}),
          ...(shape.arrowheadStyle ? { end: shape.arrowheadStyle } : {}),
        }
      : null;

  if (
    rawLineStyle === "cloud" &&
    (shapeKind === "rect" || shapeKind === "ellipse" || shapeKind === "polygon" || shapeKind === "polyline")
  ) {
    const ring = cloudRing(toPctPoints(source.stroke.geometry.segments[0] ?? []), shape);
    if (ring.length >= 2) {
      return [{
        type: "ink",
        id: source.id,
        paths: [ring],
        color,
        strokeWidthPx,
        opacity,
        shape: shapeKind,
        cloud: {
          kind: shapeKind,
          intensity: shape?.cloudIntensity ?? 2,
          ...(shape?.fillColor && shapeKind !== "polyline"
            ? { fill: { color: shape.fillColor, opacity: shape.fillOpacity ?? 1 } }
            : {}),
        },
      }];
    }
  }

  // A filled rect, ellipse or polygon becomes a /Polygon with an inside colour.
  if (
    shape?.fillColor &&
    (shapeKind === "rect" || shapeKind === "ellipse" || shapeKind === "polygon")
  ) {
    const ring = toPctPoints(source.stroke.geometry.segments[0] ?? []);
    const first = ring[0];
    const last = ring.at(-1);
    if (first && last && first.xPct === last.xPct && first.yPct === last.yPct) ring.pop();
    if (ring.length >= 3) {
      return [{
        type: "polygon",
        id: source.id,
        rings: [ring],
        color,
        fill: shape.fillColor,
        fillOpacity: shape.fillOpacity ?? 1,
        stroke: true,
        strokeWidthPx,
        opacity,
        ...(lineStyle ? { lineStyle } : {}),
        shape: shapeKind,
        ...(shapeKind === "rect" ? { squareCorners: true as const } : {}),
      }];
    }
  }

  const highlighterMultiply =
    source.kind === "highlighter" &&
    (source.stroke as { blendMode?: string }).blendMode !== "uniform";

  if (shapeKind === "line" && !heads && !shape?.midpoint) {
    const shaft = source.stroke.geometry.segments[0];
    const endpoints = toPctPoints(shaft ?? []);
    if (endpoints.length !== 2) return [];
    return [{
      type: "line",
      id: source.id,
      start: endpoints[0]!,
      end: endpoints[1]!,
      color,
      strokeWidthPx,
      opacity,
      arrow: false,
      ...(lineStyle ? { lineStyle } : {}),
      ...(highlighterMultiply ? { blendMode: "Multiply" as const } : {}),
    }];
  }

  // The drawing keeps the exact stored segments; the writer gives it the PDF
  // kind of its shape (native-shape.ts). A curved line keeps its bend as ink.
  const paths = visibleLineSegments(source.stroke.geometry.segments, shape?.midpoint)
    .map((segment) => toPctPoints(segment))
    .filter((segment) => segment.length >= 2);
  if (paths.length === 0) return [];
  return [{
    type: "ink",
    id: source.id,
    paths,
    color,
    strokeWidthPx,
    opacity,
    shape: shapeKind,
    ...(shapeKind === "rect" ? { squareCorners: true as const } : {}),
    ...(lineStyle ? { lineStyle } : {}),
    ...(lineStyle && isClosedShape(shapeKind) ? { closed: true as const } : {}),
    ...(heads ? { arrowheads: heads } : {}),
    ...(highlighterMultiply ? { blendMode: "Multiply" as const } : {}),
  }];
}

/**
 * Map one confirmed stored annotation into native export objects.
 */
export function mapSourceAnnotation(
  source: ExportSourceAnnotation,
): ExportAnnotation[] {
  const mapped = mapMark(source);
  const { subject, note } = source.stroke;
  if (!subject && !note) return mapped;
  // A mark can be several objects in the file; the one that carries its id speaks for it.
  const main = mapped.find(({ id }) => id === source.id) ?? mapped[0];
  return mapped.map((part) => (part === main ? { ...part, words: { subject, note } } : part));
}

function mapMark(source: ExportSourceAnnotation): ExportAnnotation[] {
  const stroke = source.stroke;
  if (!stroke || typeof stroke !== "object") {
    throw new UnsupportedPdfExportError("An annotation has unsupported geometry.");
  }

  if (stroke.pageScale) return [];

  if (stroke.image && stroke.geometry.type === "centerline") {
    const ring = toPctPoints(stroke.geometry.segments[0] ?? []);
    if (ring.length < 4) {
      throw new UnsupportedPdfExportError("An image annotation has unsupported geometry.");
    }
    return [{
      type: "image",
      id: source.id,
      corners: [ring[0]!, ring[1]!, ring[2]!, ring[3]!],
      src: stroke.image.src,
      opacity: stroke.opacity,
    }];
  }

  if (stroke.link) {
    const { link } = stroke;
    const ring = stroke.geometry.type === "centerline" ? toPctPoints(stroke.geometry.segments[0] ?? []) : [];
    if (ring.length < 4) throw new UnsupportedPdfExportError("A hyperlink has unsupported geometry.");
    return [{
      type: "link",
      id: source.id,
      corners: [ring[0]!, ring[1]!, ring[2]!, ring[3]!],
      color: stroke.color,
      strokeWidthPx: stroke.widthPx,
      style: link.style ?? "box",
      target:
        link.kind === "url"
          ? { href: link.href }
          : {
              ...(link.floorId === source.floorId ? {} : { floorId: link.floorId }),
              pageIndex: link.pageIndex,
              ...(link.kind === "area" ? { rect: link.rect } : {}),
            },
    }];
  }

  if (stroke.counter) {
    return [{
      type: "counter",
      id: source.id,
      points: toPctPoints(stroke.points),
      counter: stroke.counter,
      pinColor: counterPinColor(stroke),
      pinOpacity: stroke.shape?.fillOpacity ?? 1,
      numberColor: stroke.color,
    }];
  }

  if (stroke.textMarkup) {
    const bands = stroke.textMarkup.quads.map((quad) => ({
      leftPct: quad[0].xPct,
      topPct: quad[0].yPct,
      widthPct: quad[1].xPct - quad[0].xPct,
      heightPct: quad[2].yPct - quad[0].yPct,
    }));
    const leftPct = Math.min(...bands.map((band) => band.leftPct));
    const topPct = Math.min(...bands.map((band) => band.topPct));
    return [{
      type: "highlight",
      id: source.id,
      leftPct,
      topPct,
      widthPct: Math.max(...bands.map((band) => band.leftPct + band.widthPct)) - leftPct,
      heightPct: Math.max(...bands.map((band) => band.topPct + band.heightPct)) - topPct,
      color: stroke.color,
      opacity: stroke.opacity,
      bands,
      ...(textTurnOf(stroke) ? { turn: textTurnOf(stroke) } : {}),
      ...(stroke.textMarkup.kind === "highlight"
        ? { blendMode: stroke.textMarkup.overlapMode ? ("Normal" as const) : ("Multiply" as const) }
        : { markupKind: stroke.textMarkup.kind }),
      contents: stroke.textMarkup.text,
    }];
  }

  if (stroke.text && stroke.geometry.type === "centerline") {
    const points = stroke.geometry.segments[0] ?? [];
    const xs = points.map((point) => point.xPct);
    const ys = points.map((point) => point.yPct);
    if (xs.length === 0 || ys.length === 0) {
      throw new UnsupportedPdfExportError("A text annotation has unsupported geometry.");
    }
    const leftPct = Math.min(...xs);
    const topPct = Math.min(...ys);
    if (stroke.text.kind === "stamp" && !stroke.text.format) {
      return [{
        type: "stamp",
        borderPx: stroke.widthPx,
        ...(stroke.rotationDeg ? { corners: toPctPoints(points.slice(0, 4)) } : {}),
        id: source.id,
        leftPct,
        topPct,
        widthPct: Math.max(...xs) - leftPct,
        heightPct: Math.max(...ys) - topPct,
        value: stroke.text.value,
        fontSizePx: stroke.text.fontSizePx,
        color: stroke.color,
        opacity: stroke.opacity,
      }];
    }
    return [{
      type: "text",
      ...(stroke.rotationDeg ? {corners:toPctPoints(points.slice(0,4))} : {}),
      id: source.id,
      leftPct,
      topPct,
      widthPct: Math.max(...xs) - leftPct,
      heightPct: Math.max(...ys) - topPct,
      value: stroke.text.value,
      fontSizePx: stroke.text.fontSizePx,
      color: stroke.color,
      opacity: stroke.opacity,
      callout: stroke.text.kind === "callout",
      lineHeight: textLineHeight(stroke.text.kind),
      ...(stroke.text.format ? { format: stroke.text.format } : {}),
      ...(stroke.text.kind === "callout" && stroke.geometry.segments[1]?.length === 3
        ? { leader: toPctPoints(stroke.geometry.segments[1]) }
        : {}),
    }];
  }

  // 1) Shape marker wins.
  const shapeKind = stroke.shape?.kind;
  if (shapeKind) {
    const measured = stroke.geometry.type === "centerline" ? toPctPoints(stroke.geometry.segments[0] ?? []) : [];
    if (stroke.measure?.kind === "length" && measured.length === 2) {
      return [{
        type: "dimension",
        id: source.id,
        points: [measured[0]!, measured[1]!],
        measure: stroke.measure,
        color: stroke.color,
        opacity: stroke.opacity,
        strokeWidthPx: stroke.widthPx,
        lineStyle: stroke.lineStyle === "cloud" ? undefined : stroke.lineStyle,
      }];
    }
    const mapped = mapShape(source, shapeKind);
    if (mapped.length === 0) {
      throw new UnsupportedPdfExportError("An annotation has unsupported geometry.");
    }
    // Hatch lines sit on top of the shape, as on screen.
    if (
      stroke.shape?.hatch &&
      canHoldHatch(shapeKind) &&
      !stroke.measure &&
      stroke.geometry.type === "centerline"
    ) {
      const ring = toPctPoints(stroke.geometry.segments[0] ?? []);
      if (ring.length >= 3) {
        mapped.push({
          type: "ink",
          id: `${source.id}:hatch`,
          paths: [ring],
          color: stroke.color,
          strokeWidthPx: 1,
          opacity: stroke.opacity,
          hatch: stroke.shape.hatch,
          hatchShape: strokeHatchShape(stroke),
        });
      }
    }
    // A measurement carries its reading, as on screen.
    if (stroke.measure && stroke.geometry.type === "centerline") {
      const points = toPctPoints(stroke.geometry.segments[0] ?? []);
      if (points.length >= 2) {
        mapped.push({
          type: "measure-label",
          id: `${source.id}:measure-label`,
          measure: stroke.measure,
          points,
          ...(stroke.shape?.spline ? { splineStep: stroke.shape.spline.step } : {}),
          color: stroke.color,
          strokeWidthPx: stroke.widthPx,
        });
      }
    }
    return mapped;
  }

  const highlighterMultiply = source.kind === "highlighter";

  // 2) Post-erase outline → filled polygon. The outline is already the edge
  // of the ink, so it gets no line of its own: one drew the mark twice as thick.
  if (stroke.geometry.type === "outline") {
    const mapped: ExportAnnotation[] = [];
    for (const [polygonIndex, polygon] of stroke.geometry.polygons.entries()) {
      const outer = cutHoles(toPctPoints(polygon[0] ?? []), polygon.slice(1).map(toPctPoints));
      if (outer.length >= 3) {
        mapped.push({
        type: "polygon",
        id: polygonIndex === 0 ? source.id : `${source.id}:outline:${polygonIndex}`,
        rings: [outer],
        color: stroke.color,
        fill: stroke.color,
        strokeWidthPx: 0,
        opacity: stroke.opacity,
        ...(highlighterMultiply ? { blendMode: "Multiply" as const } : {}),
        });
      }
    }
    if (mapped.length === 0) {
      throw new UnsupportedPdfExportError("An annotation has unsupported geometry.");
    }
    return mapped;
  }

  // 3) Freehand ink (pen or highlighter). A tap is one point, which the
  // screen draws as a round dot; a hair-short line with round caps draws
  // the same dot in the PDF.
  const paths = stroke.geometry.segments
    .map((segment) => toPctPoints(segment))
    .map((segment) => (segment.length === 1 ? dotPath(segment[0]!) : segment))
    .filter((segment) => segment.length >= 2);
  if (paths.length === 0) {
    throw new UnsupportedPdfExportError("An annotation has unsupported geometry.");
  }
  const hasPenWidths =
    Array.isArray(stroke.penWidths) &&
    stroke.penWidths.length === (stroke.geometry.segments[0]?.length ?? 0) &&
    paths.length === 1;
  return [{
    type: "ink",
    id: source.id,
    paths,
    color: stroke.color,
    strokeWidthPx: stroke.widthPx,
    opacity: stroke.opacity,
    ...(hasPenWidths ? { penWidths: [...stroke.penWidths!] } : {}),
    ...(highlighterMultiply ? { blendMode: "Multiply" as const } : {}),
  }];
}

/** Map every confirmed row; unsupported geometry fails the whole export. */
export function mapSourceAnnotations(
  sources: ReadonlyArray<ExportSourceAnnotation>,
): ExportAnnotation[] {
  const out: ExportAnnotation[] = [];
  for (const source of sources) {
    out.push(...mapSourceAnnotation(source));
  }
  return out;
}
