"use client";

import { useSyncExternalStore } from "react";
import type { PdfPageSize } from "./pdf-base-scale-model";

/**
 * Walkthru #977: the Pages panel learns each page's shape from the viewer's
 * PDF geometry, so a thumbnail box takes its real shape on the first open,
 * before its picture is drawn. Without it the box started tall and snapped
 * to landscape when the picture landed, and the pages under it jumped.
 *
 * The viewer and the rail sit in different branches, so the page engine
 * (survey-engine/use-sheet-document.ts) and the old renderer publish here,
 * and the panel reads.
 */
type FloorShapes = {
  defaultPageSize: PdfPageSize | null;
  pageSizes: Record<number, PdfPageSize>;
};

let shapes: ReadonlyMap<string, FloorShapes> = new Map();
const listeners = new Set<() => void>();

export function publishRailPageShapes(
  floorId: string,
  defaultPageSize: PdfPageSize | null,
  pageSizes: Record<number, PdfPageSize>,
) {
  const current = shapes.get(floorId);
  if (current?.defaultPageSize === defaultPageSize && current.pageSizes === pageSizes) return;
  const next = new Map(shapes);
  next.set(floorId, { defaultPageSize, pageSizes });
  shapes = next;
  for (const listener of listeners) listener();
}

let noted = new Map<string, Record<number, PdfPageSize>>();

/** Each step draws the whole list again, so a set of 1,500 pages read one by
 * one must not take 1,500 steps: that held the page still for minutes. */
const NOTED_STEP_MS = 250;
let nextStepAt = 0;

/** The Survey page engine reads pages one at a time, so it notes each page's
 * size as it opens. The first reaches the panel at once, the ones after it in
 * steps. A page not read yet takes the shape of the first one read. */
export function noteRailPageShape(floorId: string, pageIndex: number, size: PdfPageSize) {
  if (!(size.width > 0 && size.height > 0)) return;
  if (!noted.size) {
    const wait = nextStepAt - Date.now();
    if (wait > 0) setTimeout(publishNoted, wait);
    else queueMicrotask(publishNoted);
  }
  const floor = noted.get(floorId);
  if (floor) floor[pageIndex] = size;
  else noted.set(floorId, { [pageIndex]: size });
}

const sameShape = (a: PdfPageSize, b: PdfPageSize | undefined) => Boolean(b) && a.width === b!.width && a.height === b!.height;

function publishNoted() {
  const batch = noted;
  noted = new Map();
  nextStepAt = Date.now() + NOTED_STEP_MS;
  for (const [floorId, sizes] of batch) {
    const current = shapes.get(floorId);
    if (current && Object.entries(sizes).every(([page, size]) => sameShape(size, railPageShape(shapes, floorId, Number(page))))) continue;
    publishRailPageShapes(
      floorId,
      current?.defaultPageSize ?? Object.values(sizes)[0],
      { ...current?.pageSizes, ...sizes },
    );
  }
}

/** A file page's size (any unit; only its shape is used), or undefined. */
export function railPageShape(
  all: ReadonlyMap<string, FloorShapes>,
  floorId: string,
  pageIndex: number,
): PdfPageSize | undefined {
  const floor = all.get(floorId);
  if (!floor) return undefined;
  return floor.pageSizes[pageIndex] ?? floor.defaultPageSize ?? undefined;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRailPageShapes(): ReadonlyMap<string, FloorShapes> {
  return useSyncExternalStore(subscribe, () => shapes, () => shapes);
}

/** Tests only. */
export function resetRailPageShapes() {
  shapes = new Map();
  noted = new Map();
  nextStepAt = 0;
  for (const listener of listeners) listener();
}
