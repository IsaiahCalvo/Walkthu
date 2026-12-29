"use client";

import { memo, type ComponentProps, type DragEvent, type MouseEvent, type RefObject } from "react";
import type { AnchorRect } from "./home-popover";
import type { RowMenuAt } from "./home-row-menu";
import type { Walkthrough } from "./home-types";
import { SwipeActionsRow } from "./swipe-actions-row";
import { WalkthroughCard } from "./walkthrough-card";

/** What a press on a row does, always the newest: Home writes it after each draw. */
export type RowHands = {
  click: (w: Walkthrough, event: MouseEvent<HTMLButtonElement>) => void;
  check: (w: Walkthrough, event: MouseEvent<HTMLElement>) => void;
  open: (w: Walkthrough) => void;
  warm: (w: Walkthrough) => void;
  menu: (w: Walkthrough, at: RowMenuAt) => void;
  labels: (w: Walkthrough, anchor: AnchorRect, opener: HTMLElement) => void;
  dragStart: (w: Walkthrough, event: DragEvent<HTMLElement>) => void;
  dragEnd: () => void;
  explain: (reason: string) => void;
};

type Card = ComponentProps<typeof WalkthroughCard>;

type HomeRowProps = Pick<
  Card,
  | "w" | "updatedAtReferenceTimeMs" | "layout" | "density" | "columns" | "labels" | "nowMs" | "meta"
  | "sortKey" | "nameSiblings" | "offline" | "selectMode" | "selected" | "picked"
> & {
  hands: RefObject<RowHands>;
  hasMenu: boolean;
  /** Several rows are picked: the row shows its box. */
  hasCheck: boolean;
  /** Opening it can be got ready while the mouse is over it. */
  warms: boolean;
  drags: boolean;
  dragging: boolean;
  /** A phone's swipe buttons; none on a computer. */
  swipe?: ComponentProps<typeof SwipeActionsRow>["actions"];
};

const NO_SWIPE: ComponentProps<typeof SwipeActionsRow>["actions"] = [];

/**
 * One document in Home's list or tiles. It is drawn again only when what it
 * shows has changed, so picking one row, or coming back from Projects, no
 * longer draws every row anew (KAL-1054).
 */
export const HomeRow = memo(function HomeRow({
  hands,
  hasMenu,
  hasCheck,
  warms,
  drags,
  dragging,
  swipe,
  ...shown
}: HomeRowProps) {
  const { w, layout } = shown;
  const card = (
    <WalkthroughCard
      {...shown}
      onLabels={layout === "list" ? (anchor, opener) => hands.current.labels(w, anchor, opener) : undefined}
      onCheck={hasCheck ? (event) => hands.current.check(w, event) : undefined}
      onOpenMenu={hasMenu ? (at) => hands.current.menu(w, at) : undefined}
      drag={drags ? {
        dragging,
        onDragStart: (event) => hands.current.dragStart(w, event),
        onDragEnd: () => hands.current.dragEnd(),
      } : undefined}
      onClick={(event) => hands.current.click(w, event)}
      onOpen={() => hands.current.open(w)}
      onOpenIntent={warms ? () => hands.current.warm(w) : undefined}
    />
  );
  if (layout === "grid") return card;
  return (
    // A phone card slides right for Share and left for Delete, as Survey's
    // does (KAL-932, KAL-907 round 5).
    <SwipeActionsRow disabled={!swipe} lead="share" actions={swipe ?? NO_SWIPE} onExplain={(reason) => hands.current.explain(reason)}>
      {card}
    </SwipeActionsRow>
  );
});
