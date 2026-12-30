import { useCallback, useLayoutEffect, useSyncExternalStore } from "react";
import type { MarkWords } from "@/lib/mark-words";
import type { ImportedLineStyle } from "@/lib/imported-shape-line-style";
import type { QuickBarMark, QuickBarStylePatch } from "./selection-quick-bar";
import type { StrokeTransform } from "./stroke-selection-model";

/**
 * Nodes, drawn marks and the PDF's own marks live in three layers, but a pick
 * can hold all of them. As in Survey, a drag or an arrow key on one moves
 * everything picked on the page. Each layer offers here what it has picked on
 * a page, and the layer that is dragged asks the others to come along.
 */

/** Page fractions, 0 to 1. */
export type PickBox = { left: number; top: number; right: number; bottom: number };

export type PickMover = {
  /** Holds what is picked now and gives its box; null when there is nothing to move. */
  begin(): PickBox | null;
  /** Shows what is held moved by page fractions, without saving. */
  preview(dx: number, dy: number): void;
  /** Saves the move. Saves with one group id make one Undo step. */
  drop(dx: number, dy: number, groupId: string): void;
  /** Lets go and puts everything back. Does nothing after a drop. */
  cancel(): void;
  /** The PDF's own marks only: the group frame's resize or turn. False when a mark would leave the page. */
  previewFrame?(change: StrokeTransform, page: { w: number; h: number }): boolean;
  dropFrame?(change: StrokeTransform, page: { w: number; h: number }, groupId: string): void;
  /** The PDF's own marks only: deletes what is picked. */
  remove?(groupId: string): void;
  /** The PDF's own marks only: a change from the bar. Without a group id it only shows; null puts it back. */
  restyle?(patch: QuickBarStylePatch<ImportedLineStyle> | null, groupId?: string): void;
  /** The PDF's own marks only: a change typed or picked in the Properties panel. */
  edit?(change: PickEdit, groupId: string): void;
  /** The PDF's own marks only: copies what is picked, moved by page fractions. Gives a call that picks the copies. */
  duplicate?(dx: number, dy: number, groupId: string): () => void;
};

/** "imported" is the PDF's own marks. */
export type PickMoverKind = "marks" | "nodes" | "imported";

const movers = new Map<string, { walkthroughId: string; kind: PickMoverKind; pageKey: string; mover: PickMover }>();

const keyOf = (walkthroughId: string, kind: PickMoverKind, pageKey: string) =>
  `${kind}\u0000${walkthroughId}\u0000${pageKey}`;

export function registerPickMover(
  walkthroughId: string,
  kind: PickMoverKind,
  pageKey: string,
  mover: PickMover,
): () => void {
  const key = keyOf(walkthroughId, kind, pageKey);
  const entry = { walkthroughId, kind, pageKey, mover };
  movers.set(key, entry);
  return () => {
    if (movers.get(key) === entry) movers.delete(key);
  };
}

type HeldPick = { mover: PickMover; box: PickBox };

/** Several layers' picks as one: they show, save and let go together. */
function joinHeld(held: readonly HeldPick[]): HeldPick | null {
  if (held.length < 2) return held[0] ?? null;
  const movers = held.map(({ mover }) => mover);
  return {
    box: unionPickBox(held.map(({ box }) => box))!,
    mover: {
      begin: () => unionPickBox(movers.map((mover) => mover.begin())),
      preview: (dx, dy) => movers.forEach((mover) => mover.preview(dx, dy)),
      drop: (dx, dy, groupId) => movers.forEach((mover) => mover.drop(dx, dy, groupId)),
      cancel: () => movers.forEach((mover) => mover.cancel()),
    },
  };
}

/** Takes hold of the other layers' picks on this page, or null when they have none. */
export function holdPick(
  walkthroughId: string,
  kinds: readonly PickMoverKind[],
  pageKey: string,
): HeldPick | null {
  return joinHeld(kinds.flatMap((kind) => {
    const mover = movers.get(keyOf(walkthroughId, kind, pageKey))?.mover;
    const box = mover?.begin() ?? null;
    return mover && box ? [{ mover, box }] : [];
  }));
}

/** The same for every page of a walk, for the arrow keys. */
export function holdPickOnEveryPage(walkthroughId: string, kinds: readonly PickMoverKind[]) {
  const pages = new Set(
    [...movers.values()].filter((entry) => entry.walkthroughId === walkthroughId).map((entry) => entry.pageKey),
  );
  const held = new Map<string, HeldPick>();
  for (const pageKey of pages) {
    const pick = holdPick(walkthroughId, kinds, pageKey);
    if (pick) held.set(pageKey, pick);
  }
  return held;
}

export function unionPickBox(boxes: readonly (PickBox | null | undefined)[]): PickBox | null {
  const real = boxes.filter((box): box is PickBox => Boolean(box));
  if (real.length === 0) return null;
  return {
    left: Math.min(...real.map((box) => box.left)),
    top: Math.min(...real.map((box) => box.top)),
    right: Math.max(...real.map((box) => box.right)),
    bottom: Math.max(...real.map((box) => box.bottom)),
  };
}

/** The move cut short where the box would leave the page, so the pick stays whole. */
export function clampPickMove(box: PickBox, dx: number, dy: number) {
  return {
    dx: Math.max(Math.min(0, -box.left), Math.min(Math.max(0, 1 - box.right), dx)),
    dy: Math.max(Math.min(0, -box.top), Math.min(Math.max(0, 1 - box.bottom), dy)),
  };
}

const pdfMovers = (walkthroughId: string) =>
  [...movers.values()].filter((entry) => entry.walkthroughId === walkthroughId && entry.kind === "imported");

/** Deletes the PDF's own marks that are picked, in the same Undo step as the rest. */
export function removePickedPdfMarks(walkthroughId: string, groupId: string): void {
  for (const { mover } of pdfMovers(walkthroughId)) mover.remove?.(groupId);
}

/**
 * Copies the PDF's own marks that are picked, in the same Undo step as the
 * rest. Gives a call that picks the copies.
 */
export function duplicatePickedPdfMarks(
  walkthroughId: string,
  stepOn: (pageKey: string, box: PickBox) => { dx: number; dy: number },
  groupId: string,
): () => void {
  const picks = pdfMovers(walkthroughId).flatMap(({ pageKey, mover }) => {
    const { box } = pickedOn(walkthroughId, "imported", pageKey);
    if (!box) return [];
    const { dx, dy } = stepOn(pageKey, box);
    return mover.duplicate?.(dx, dy, groupId) ?? [];
  });
  return () => picks.forEach((pick) => pick());
}

/** Paints the PDF's own marks that are picked with a change from the bar or the tool row. */
export function restylePickedPdfMarks(
  walkthroughId: string,
  patch: QuickBarStylePatch<ImportedLineStyle> | null,
  groupId?: string,
): void {
  for (const { mover } of pdfMovers(walkthroughId)) mover.restyle?.(patch, groupId);
}

/** Makes a change from the Properties panel to the PDF's own marks that are picked. */
export function editPickedPdfMarks(walkthroughId: string, change: PickEdit, groupId: string): void {
  for (const { mover } of pdfMovers(walkthroughId)) mover.edit?.(change, groupId);
}

/** How many of the PDF's own marks are picked in a walk. */
export const pdfMarksPicked = (walkthroughId: string): number =>
  pdfMovers(walkthroughId).reduce((count, { pageKey }) => count + pickedOn(walkthroughId, "imported", pageKey).count, 0);

/** How many Nodes of a walk are picked, on every page. */
export const nodesPicked = (walkthroughId: string): number =>
  [...movers.values()]
    .filter((entry) => entry.walkthroughId === walkthroughId && entry.kind === "nodes")
    .reduce((count, { pageKey }) => count + pickedOn(walkthroughId, "nodes", pageKey).count, 0);

/** What the Properties panel reads of one picked mark. */
export type PickedMarkFacts = {
  id: string;
  /** Its kind's name, such as "Rectangle". */
  kind: string;
  locked: boolean;
  movable: boolean;
  /** The box round it as it sits on the page, turned corners and all. */
  box: PickBox;
  /** Its own size before its turn, as parts of the page's width and height. */
  width: number;
  height: number;
  /** Degrees, clockwise. */
  turn: number;
  /** Its own size can be typed; its turn can be typed. */
  sizable: boolean;
  turnable: boolean;
  /** The colours to list under "Selected colors". */
  colours: readonly string[];
  /** False on a mark that can't keep a Subject and a Note. */
  takesWords: boolean;
  subject?: string;
  note?: string;
  /** An account id on your own marks, a name on the PDF's. */
  author?: string | null;
  created?: string | null;
};

/** A change from the Properties panel to every picked mark that takes it. Sizes are parts of the page. */
export type PickEdit =
  | { kind: "words"; words: MarkWords }
  | { kind: "recolour"; from: string; to: string }
  | { kind: "size"; field: "w" | "h"; value: number }
  | { kind: "turn"; angle: number };

/** What one layer has picked on a page, for the one frame and bar round a mixed pick. */
export type PickSummary = {
  count: number;
  /** The PDF's own marks only. */
  ids: readonly string[];
  box: PickBox | null;
  locked: boolean;
  /** The group frame may resize and turn all of them. */
  transformable: boolean;
  /** Turned by something other than a quarter turn: the frame keeps its proportions. */
  slanted: boolean;
  /** A drag that began in that layer is moving the pick. */
  dragging: boolean;
  /** The PDF's own marks only: what the bar shows for each; empty when one of them takes no paint. */
  paint: readonly QuickBarMark<ImportedLineStyle>[];
  /** The PDF's own marks only: all of them can be copied. */
  copyable: boolean;
  /** The PDF's own marks only, for the Properties panel. */
  panel?: { pageKey: string; marks: readonly PickedMarkFacts[] };
};

const NOTHING_PICKED: PickSummary = {
  count: 0,
  ids: [],
  box: null,
  locked: false,
  transformable: false,
  slanted: false,
  dragging: false,
  paint: [],
  copyable: false,
};
const summaries = new Map<string, PickSummary>();
const summaryListeners = new Set<() => void>();

export function publishPick(
  walkthroughId: string,
  kind: PickMoverKind,
  pageKey: string,
  summary: PickSummary | null,
): void {
  const key = keyOf(walkthroughId, kind, pageKey);
  if (JSON.stringify(summaries.get(key) ?? null) === JSON.stringify(summary)) return;
  if (summary) summaries.set(key, summary);
  else summaries.delete(key);
  for (const listener of [...summaryListeners]) listener();
}

export const pickedOn = (walkthroughId: string, kind: PickMoverKind, pageKey: string): PickSummary =>
  summaries.get(keyOf(walkthroughId, kind, pageKey)) ?? NOTHING_PICKED;

const subscribeToPicks = (listener: () => void) => {
  summaryListeners.add(listener);
  return () => void summaryListeners.delete(listener);
};

export function usePickedOn(walkthroughId: string, kind: PickMoverKind, pageKey: string): PickSummary {
  const read = useCallback(() => pickedOn(walkthroughId, kind, pageKey), [kind, pageKey, walkthroughId]);
  return useSyncExternalStore(subscribeToPicks, read, () => NOTHING_PICKED);
}

export const pickedPdfMarks = (walkthroughId: string): PickSummary => {
  // A pick lives on one page.
  for (const { pageKey } of pdfMovers(walkthroughId)) {
    const pick = pickedOn(walkthroughId, "imported", pageKey);
    if (pick.count > 0) return pick;
  }
  return NOTHING_PICKED;
};

/** The PDF's own marks that are picked in a walk, on whichever page they are. */
export function usePickedPdfMarks(walkthroughId: string): PickSummary {
  const read = useCallback(() => pickedPdfMarks(walkthroughId), [walkthroughId]);
  return useSyncExternalStore(subscribeToPicks, read, () => NOTHING_PICKED);
}

/** Takes hold of the picked PDF marks that can move, for one typed change. */
export function holdPickedPdfMarks(walkthroughId: string): PickMover | null {
  return pdfMovers(walkthroughId).find(({ mover }) => mover.begin())?.mover ?? null;
}

/** Says how many a layer has picked on a page, for a layer whose box the others work out themselves. */
export function usePublishCount(walkthroughId: string, kind: PickMoverKind, pageKey: string, count: number): void {
  useLayoutEffect(() => {
    if (count === 0) return;
    publishPick(walkthroughId, kind, pageKey, { ...NOTHING_PICKED, count });
    return () => publishPick(walkthroughId, kind, pageKey, null);
  }, [count, kind, pageKey, walkthroughId]);
}
