import type { AnnotationPoint, CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import type { MarkCounter } from "@/lib/survey-tool-marks";
import {
  renumberCounters,
  type CounterPages,
} from "@/vendor/survey-viewer/src/utils/counterNumbering";
import { getCounterRenderGeometry, placeCounterInResizeBox } from "@/vendor/survey-viewer/src/utils/counterGeometry";

/**
 * Survey's Counter: numbered pins that count together. A pin is saved as an
 * ellipse round its body: the shape's fill is the pin's colour, the mark's own
 * colour is the number's.
 */
export const COUNTER_SIZE_PT = 14;
/** Survey keeps the smallest pin big enough to press. */
export const COUNTER_MIN_SIZE_PT = 4;
export const COUNTER_ANGLE_DEG = 225;
export const COUNTER_PIN_COLOR = "#ef4444";
export const COUNTER_NUMBER_COLOR = "#ffffff";
export const COUNTER_FONT = "-apple-system, system-ui, sans-serif";
/** How far the tail's tip sits from the pin's middle, in radii. */
export const COUNTER_TIP_REACH = 1.5;

type Size = { width: number; height: number };
type Point = { x: number; y: number };
type CounterStroke = Pick<CanonicalAnnotationStroke, "points" | "color"> & {
  shape?: { fillColor?: string; fillOpacity?: number };
  counter?: MarkCounter;
};

const RING_STEPS = 32;

/** The ring a pin is saved as; `center` and `radius` in the units of `page`. */
export function counterRing(center: Point, radius: number, page: Size): AnnotationPoint[] {
  return Array.from({ length: RING_STEPS + 1 }, (_, step) => {
    const angle = ((step % RING_STEPS) / RING_STEPS) * Math.PI * 2;
    return {
      xPct: (center.x + radius * Math.cos(angle)) / page.width,
      yPct: (center.y + radius * Math.sin(angle)) / page.height,
    };
  });
}

/** A pin's middle and radius on a page of this size. */
export function counterBody(points: readonly AnnotationPoint[], page: Size): { center: Point; radius: number } | null {
  if (points.length === 0) return null;
  const xs = points.map((point) => point.xPct * page.width);
  const ys = points.map((point) => point.yPct * page.height);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const radius = (right - left + bottom - top) / 4;
  return radius > 0 ? { center: { x: (left + right) / 2, y: (top + bottom) / 2 }, radius } : null;
}

/** The page's size in points. A page with none (a photo) counts as Letter wide; a pin is round, so it tells the height. */
export function counterPageSize(points: readonly AnnotationPoint[], known: Size | undefined): Size {
  if (known) return known;
  const span = (of: (point: AnnotationPoint) => number) => Math.max(...points.map(of)) - Math.min(...points.map(of));
  return { width: 612, height: (612 * span((point) => point.xPct)) / span((point) => point.yPct) };
}

export const counterPinColor = (stroke: CounterStroke) => stroke.shape?.fillColor ?? COUNTER_PIN_COLOR;

/** What to draw for a pin on a page of this size. */
export function counterDrawing(stroke: CounterStroke, page: Size) {
  const body = stroke.counter ? counterBody(stroke.points, page) : null;
  if (!body || !stroke.counter) return null;
  const { displayNumber, pointerAngle } = stroke.counter;
  return {
    ...getCounterRenderGeometry(body.center.x, body.center.y, body.radius, pointerAngle, displayNumber),
    label: String(displayNumber),
    pinColor: counterPinColor(stroke),
    pinOpacity: stroke.shape?.fillOpacity ?? 1,
    numberColor: stroke.color,
  };
}

/** The drop's outline as points, round from its tip, for what can't take a curve. */
export function counterOutline({
  center,
  radius,
  tip,
  tangent1,
  tangent2,
}: Pick<ReturnType<typeof getCounterRenderGeometry>, "center" | "radius" | "tip" | "tangent1" | "tangent2">): Point[] {
  const from = Math.atan2(tangent1.y - center.y, tangent1.x - center.x);
  const to = Math.atan2(tangent2.y - center.y, tangent2.x - center.x);
  const sweep = (to - from + Math.PI * 4) % (Math.PI * 2);
  return [
    tip,
    ...Array.from({ length: RING_STEPS * 2 + 1 }, (_, step) => {
      const angle = from + (sweep * step) / (RING_STEPS * 2);
      return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
    }),
  ];
}

/** The stroke a new pin saves. */
export function counterStroke({
  center,
  radius,
  page,
  pinColor,
  pinOpacity,
  numberColor,
  counter,
}: {
  center: Point;
  radius: number;
  page: Size;
  pinColor: string;
  pinOpacity: number;
  numberColor: string;
  counter: MarkCounter;
}): CanonicalAnnotationStroke {
  const points = counterRing(center, radius, page);
  return {
    points,
    geometry: { type: "centerline", segments: [points] },
    color: numberColor,
    opacity: 1,
    widthPx: 1,
    shape: { kind: "ellipse", fillColor: pinColor, fillOpacity: pinOpacity },
    counter: { ...counter, numberColor },
  } as CanonicalAnnotationStroke;
}

/** The same pin at another place, size or turn. */
export function posedCounter<S extends CounterStroke>(
  stroke: S,
  { center, radius, angle }: { center: Point; radius: number; angle?: number },
  page: Size,
): S {
  const points = counterRing(center, radius, page);
  return {
    ...stroke,
    points,
    geometry: { type: "centerline", segments: [points] },
    ...(angle === undefined || !stroke.counter
      ? {}
      : { counter: { ...stroke.counter, pointerAngle: Math.round((((angle % 360) + 360) % 360) * 1000) / 1000 } }),
  };
}

/** The same pin at another size, its middle where it was. */
export function resizedCounter<S extends CounterStroke>(stroke: S, radius: number, page: Size): S {
  const body = counterBody(stroke.points, page);
  return body ? posedCounter(stroke, { center: body.center, radius }, page) : stroke;
}

/**
 * The box a pin is sized by, as a turned rectangle: its tail points to the
 * top, so the box is 2 radii wide and 2.5 tall (Survey's double-click box).
 */
export function counterBoxStroke<S extends CounterStroke>(stroke: S, page: Size): S & { rotationDeg?: number } {
  const body = stroke.counter && counterBody(stroke.points, page);
  if (!body) return stroke;
  const { center, radius } = body;
  const rotationDeg = (stroke.counter!.pointerAngle + 450) % 360;
  const turn = (rotationDeg * Math.PI) / 180;
  const at = (x: number, y: number) => ({
    xPct: (center.x + x * Math.cos(turn) - y * Math.sin(turn)) / page.width,
    yPct: (center.y + x * Math.sin(turn) + y * Math.cos(turn)) / page.height,
  });
  const points = [
    at(-radius, -1.5 * radius),
    at(radius, -1.5 * radius),
    at(radius, radius),
    at(-radius, radius),
    at(-radius, -1.5 * radius),
  ];
  return { ...stroke, counter: undefined, points, geometry: { type: "centerline", segments: [points] }, rotationDeg } as S & { rotationDeg?: number };
}

/** The pin back from its box after a drag. A pin stays round: the side that moved gives its size. */
export function counterFromBox<S extends CounterStroke>(
  stroke: S,
  box: { points: readonly AnnotationPoint[]; rotationDeg?: number },
  page: Size,
  minRadius = 0,
): S {
  const before = counterBody(stroke.points, page);
  const [a, b, c, d] = box.points.map((point) => ({ x: point.xPct * page.width, y: point.yPct * page.height }));
  if (!before || !stroke.counter || !a || !b || !c || !d) return stroke;
  const byWidth = Math.hypot(b.x - a.x, b.y - a.y) / 2;
  const byHeight = Math.hypot(d.x - a.x, d.y - a.y) / 2.5;
  const radius = Math.max(
    minRadius,
    Math.abs(byWidth - before.radius) >= Math.abs(byHeight - before.radius) ? byWidth : byHeight,
  );
  const boxAngleDeg = box.rotationDeg ?? 0;
  const { left, top, pointerAngle } = placeCounterInResizeBox({
    centerX: (a.x + c.x) / 2,
    centerY: (a.y + c.y) / 2,
    radius,
    boxAngleDeg,
    pointerAngle: boxAngleDeg - 90,
    flipY: false,
  });
  return posedCounter(stroke, { center: { x: left + radius, y: top + radius }, radius, angle: pointerAngle }, page);
}

type Marks = Record<string, ReadonlyArray<{ id: string; stroke: CounterStroke }>>;

/** Every pin in Survey's own form, for its numbering and its list of counts. */
export function counterPages(byPage: Marks): CounterPages {
  const pages: CounterPages = {};
  for (const [pageKey, marks] of Object.entries(byPage)) {
    const objects = marks.flatMap(({ id, stroke }) =>
      stroke.counter
        ? [{ id, fill: counterPinColor(stroke), data: { ...stroke.counter, type: "counter" as const, numberColor: stroke.color } }]
        : [],
    );
    if (objects.length > 0) pages[pageKey] = { objects };
  }
  return pages;
}

/**
 * The marks with each pin's number counted afresh, over every page: take a pin
 * away and the ones after it close up. Nothing is saved for it. Give it every
 * page's marks, or a count that runs over pages starts again on each.
 */
export function withCounterNumbers<M extends { id: string; stroke: CounterStroke }>(
  byPage: Record<string, M[]>,
): Record<string, M[]> {
  const pages = counterPages(byPage);
  if (Object.keys(pages).length === 0) return byPage;
  const numbers = new Map(
    Object.values(renumberCounters(pages)).flatMap(({ objects }) => objects.map(({ id, data }) => [id, data] as const)),
  );
  let next = byPage;
  for (const pageKey of Object.keys(pages)) {
    let touched = false;
    const marks = byPage[pageKey]!.map((mark) => {
      const counter = mark.stroke.counter;
      const data = counter && numbers.get(mark.id);
      if (!data || (data.displayNumber === counter.displayNumber && data.seriesStart === counter.seriesStart)) return mark;
      touched = true;
      const { displayNumber, seriesStart } = data;
      return { ...mark, stroke: { ...mark.stroke, counter: { ...counter, displayNumber, seriesStart } } };
    });
    if (touched) next = { ...next, [pageKey]: marks };
  }
  return next;
}

export type CountPatch = { pinColor?: string; pinOpacity?: number; numberColor?: string; seriesName?: string; seriesStart?: number };

/** A pin with a change to its whole count on it. */
export function patchedCounter<S extends CounterStroke>(stroke: S, patch: CountPatch): S {
  if (!stroke.counter) return stroke;
  const { pinColor, pinOpacity, numberColor, seriesName, seriesStart } = patch;
  return {
    ...stroke,
    ...(numberColor === undefined ? {} : { color: numberColor }),
    shape: {
      ...stroke.shape,
      ...(pinColor === undefined ? {} : { fillColor: pinColor }),
      ...(pinOpacity === undefined ? {} : { fillOpacity: pinOpacity }),
    },
    counter: {
      ...stroke.counter,
      ...(numberColor === undefined ? {} : { numberColor }),
      ...(seriesName === undefined ? {} : { seriesName }),
      ...(seriesStart === undefined ? {} : { seriesStart }),
    },
  };
}
