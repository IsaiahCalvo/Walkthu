/**
 * Nodes and drawn marks live in two layers, but a pick can hold both. As in
 * Survey, a drag or an arrow key on one moves everything picked on the page.
 * Each layer offers here what it has picked on a page, and the layer that is
 * dragged asks the other one to come along.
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
};

export type PickMoverKind = "marks" | "nodes";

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

/** Takes hold of the other layer's pick on this page, or null when it has none. */
export function holdPick(
  walkthroughId: string,
  kind: PickMoverKind,
  pageKey: string,
): { mover: PickMover; box: PickBox } | null {
  const mover = movers.get(keyOf(walkthroughId, kind, pageKey))?.mover;
  const box = mover?.begin() ?? null;
  return mover && box ? { mover, box } : null;
}

/** The same for every page of a walk, for the arrow keys. */
export function holdPickOnEveryPage(walkthroughId: string, kind: PickMoverKind) {
  const held = new Map<string, { mover: PickMover; box: PickBox }>();
  for (const entry of movers.values()) {
    if (entry.walkthroughId !== walkthroughId || entry.kind !== kind) continue;
    const box = entry.mover.begin();
    if (box) held.set(entry.pageKey, { mover: entry.mover, box });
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
