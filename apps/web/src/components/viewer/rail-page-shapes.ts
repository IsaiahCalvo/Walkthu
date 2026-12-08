"use client";

import { useSyncExternalStore } from "react";
import type { PdfPageSize } from "./pdf-base-scale-model";

/**
 * Walkthru #977: the Pages panel learns each page's shape from the viewer's
 * PDF geometry, so a thumbnail box takes its real shape on the first open,
 * before its picture is drawn. Without it the box started tall and snapped
 * to landscape when the picture landed, and the pages under it jumped.
 *
 * The viewer and the rail sit in different branches, so the renderer
 * publishes here and the panel reads.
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
  for (const listener of listeners) listener();
}
