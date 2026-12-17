import { makeStroke, type MarkPoint, type MarkStroke, type PlanMark } from "./marks";

// Native's Counter: numbered markers as ordinary text ("#1", "#2", ...), so
// older clients can show, move and edit them. Shared by native's own plan
// (usePlanMarks.count) and the engine plan, where native builds the number
// and the page saves it as one of its own marks (KAL-953).

const COUNTER_LABEL = /^#\d{1,8}$/;

/** The number a counter mark carries, or null for any other mark. */
export function counterNumberOf(mark: Pick<PlanMark, "stroke" | "deleted_at">): number | null {
  const label = mark.stroke.text;
  if (mark.deleted_at || label?.kind !== "text" || !COUNTER_LABEL.test(label.value)) return null;
  return Number(label.value.slice(1));
}

/** The next number on a page: one past the highest counter mark on it, from 1. */
export function nextCounterNumber(pageMarks: Iterable<Pick<PlanMark, "stroke" | "deleted_at">>): number {
  let next = 1;
  for (const mark of pageMarks) {
    const n = counterNumberOf(mark);
    if (n !== null) next = Math.max(next, n + 1);
  }
  return next;
}

/** The text mark for number `n` centred on `point`, sized for the page at native's 100%. */
export function counterStroke(n: number, point: MarkPoint, pageWidth: number, pageHeight: number): MarkStroke {
  const text = "#" + n;
  const stroke = makeStroke("text", [point], text, pageWidth);
  const size = stroke.text!.fontSizePx;
  const w = Math.min(1, (text.length * 0.8 + 0.25) * size / pageWidth);
  const h = Math.min(1, 1.4 * size / pageHeight);
  const x = Math.max(0, Math.min(point.xPct - w / 2, 1 - w));
  const y = Math.max(0, Math.min(point.yPct - h / 2, 1 - h));
  const origin = { xPct: x, yPct: y };
  stroke.points = [origin, { xPct: x + w, yPct: y }, { xPct: x + w, yPct: y + h }, { xPct: x, yPct: y + h }, origin];
  stroke.geometry = { type: "centerline", segments: [stroke.points] };
  return stroke;
}

/** How long a number handed to the engine page is held while its save reads back. */
export const ENGINE_COUNT_HOLD_MS = 15_000;

export type HeldCount = { floorId: string; pageIndex: number; n: number; at: number };

/**
 * The engine plan's next number on a page: as native's own plan numbers it,
 * also past numbers just handed to the page that native hasn't read back
 * yet, so quick taps never repeat one. `held` comes back with the numbers
 * that are still out (not yet read back, not past ENGINE_COUNT_HOLD_MS).
 */
export function engineCounterNumber(
  page: { floorId: string; pageIndex: number },
  pageMarks: Array<Pick<PlanMark, "stroke" | "deleted_at">>,
  held: readonly HeldCount[],
  now: number,
): { n: number; held: HeldCount[] } {
  const shown = new Set(pageMarks.map(counterNumberOf).filter((n): n is number => n !== null));
  const out = held.filter((entry) =>
    now - entry.at < ENGINE_COUNT_HOLD_MS &&
    !(entry.floorId === page.floorId && entry.pageIndex === page.pageIndex && shown.has(entry.n)));
  let n = nextCounterNumber(pageMarks);
  for (const entry of out) {
    if (entry.floorId === page.floorId && entry.pageIndex === page.pageIndex) n = Math.max(n, entry.n + 1);
  }
  return { n, held: [...out, { floorId: page.floorId, pageIndex: page.pageIndex, n, at: now }] };
}
