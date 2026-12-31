"use client";

import { useSyncExternalStore } from "react";
import type { MarkCounter } from "@/lib/survey-tool-marks";
import {
  COUNTER_ANGLE_DEG,
  COUNTER_NUMBER_COLOR,
  COUNTER_PIN_COLOR,
  COUNTER_SIZE_PT,
} from "@/lib/counter-marks";

/** What the Counter's next pin is: its count, its size and its two colours. */
export type CounterTool = {
  /** The count new pins join. Null: the next pin starts one. */
  seriesId: string | null;
  sizePt: number;
  pinColor: string;
  pinOpacity: number;
  numberColor: string;
  /** A duplicated count waits here, name and start number, for its first pin. */
  copied: { seriesId: string; seriesName: string; seriesStart: number } | null;
};

const START: CounterTool = {
  seriesId: null,
  sizePt: COUNTER_SIZE_PT,
  pinColor: COUNTER_PIN_COLOR,
  pinOpacity: 1,
  numberColor: COUNTER_NUMBER_COLOR,
  copied: null,
};

let state = START;
let owner: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getCounterTool = () => state;
export function setCounterTool(patch: Partial<CounterTool>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}
/** Each document starts with no count on, as Survey. The size and colours stay. */
export function openCounterDocument(walkthroughId: string | null) {
  if (owner === walkthroughId) return;
  owner = walkthroughId;
  if (state.seriesId) setCounterTool({ seriesId: null, copied: null });
}
export const useCounterTool = () => useSyncExternalStore(subscribe, getCounterTool, () => START);

export const newSeriesId = () => `series-${Date.now()}`;

type Pin = { stroke: { counter?: MarkCounter; color: string; shape?: { fillColor?: string; fillOpacity?: number } } };

/** The next pin of the count that is on; starts a count when none is. */
export function nextPin(marks: Iterable<Pin>): {
  counter: MarkCounter;
  pinColor: string;
  pinOpacity: number;
  numberColor: string;
} {
  if (!state.seriesId) setCounterTool({ seriesId: newSeriesId() });
  const seriesId = state.seriesId!;
  let first: Pin | null = null;
  let count = 0;
  for (const mark of marks) {
    const counter = mark.stroke.counter;
    if (counter?.seriesId !== seriesId) continue;
    count += 1;
    if (!first || counter.createdAt < first.stroke.counter!.createdAt) first = mark;
  }
  const from = first?.stroke.counter;
  const copied = !from && state.copied?.seriesId === seriesId ? state.copied : null;
  const seriesStart = from?.seriesStart ?? copied?.seriesStart ?? 1;
  const seriesName = from?.seriesName ?? copied?.seriesName;
  return {
    counter: {
      seriesId,
      createdAt: Date.now(),
      seriesStart,
      displayNumber: seriesStart + count,
      pointerAngle: COUNTER_ANGLE_DEG,
      ...(seriesName ? { seriesName } : {}),
      ...(from?.seriesOrder !== undefined ? { seriesOrder: from.seriesOrder } : {}),
    },
    pinColor: first?.stroke.shape?.fillColor ?? state.pinColor,
    pinOpacity: first ? first.stroke.shape?.fillOpacity ?? 1 : state.pinOpacity,
    numberColor: first?.stroke.color ?? state.numberColor,
  };
}

/** Each pin's number as the page shows it; a pin saved before another was taken away still holds its old one. */
let shown: ReadonlyMap<string, number> = new Map();
export function setShownNumbers(marks: Iterable<{ id: string } & Pin>) {
  shown = new Map([...marks].flatMap(({ id, stroke }) => (stroke.counter ? [[id, stroke.counter.displayNumber] as const] : [])));
}
/** Marks read from the server, with the numbers the page shows. */
export function withShownNumbers<M extends { id: string } & Pin>(marks: M[]): M[] {
  return marks.map((mark) => {
    const displayNumber = shown.get(mark.id);
    const { counter } = mark.stroke;
    if (!counter || displayNumber === undefined || displayNumber === counter.displayNumber) return mark;
    return { ...mark, stroke: { ...mark.stroke, counter: { ...counter, displayNumber } } };
  });
}

/** A change to a whole count, asked for by the toolbar and made by the page. */
export type CounterRequest = { walkthroughId: string } & (
  | {
      kind: "patch";
      seriesId: string;
      patch: { pinColor?: string; pinOpacity?: number; numberColor?: string; seriesName?: string; seriesStart?: number };
      phase?: "preview" | "commit" | "cancel";
    }
  | { kind: "order"; seriesIds: readonly string[] }
  | { kind: "size"; annotationId: string; sizePt: number }
  | { kind: "delete"; seriesId: string }
);
export const COUNTER_REQUEST_EVENT = "walkthru:counter-request";
export function requestCounterChange(detail: CounterRequest) {
  window.dispatchEvent(new CustomEvent(COUNTER_REQUEST_EVENT, { detail }));
}
