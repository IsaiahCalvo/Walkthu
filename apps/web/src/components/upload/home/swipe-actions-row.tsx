"use client";

import type { MouseEvent, ReactNode } from "react";
import SurveySwipeActionsRow from "@/vendor/survey-viewer/src/components/SwipeActionsRow.jsx";

export type SwipeAction = {
  /** What it is: share, duplicate, move, copy or delete slide; others stay in the row's menu. */
  key: string;
  /** The short word under the icon ("Move"). */
  label: string;
  danger?: boolean;
  /** Set: the action can't run; a tap shows this reason instead. */
  reason?: string | null;
  run: () => void;
};

/** Survey's icon for each action that slides. */
const ICONS: Record<string, string> = {
  share: "share",
  duplicate: "duplicate",
  move: "moveTo",
  copy: "copy",
  delete: "trash",
};

/**
 * Slide a phone row to act on it: Survey's own SwipeActionsRow, so the blocks,
 * the springs and the fold are the same in both apps. Walkthru drew a copy of
 * it until Dec 30, and the two shared class names: once Survey's styles were
 * on the page, the copy's red Delete sat outside the row and a swipe showed an
 * empty gap (KAL-1018).
 *
 * What is Walkthru's: a blocked action gives its reason in Home's own message,
 * and a row with nothing to slide is just the row.
 */
export function SwipeActionsRow({
  actions,
  children,
  disabled = false,
  onExplain,
  lead = null,
}: {
  actions: SwipeAction[];
  children: ReactNode;
  disabled?: boolean;
  onExplain?: (reason: string) => void;
  /** The action that slides in from the left (Documents: Share). */
  lead?: string | null;
}) {
  const sliding = actions.filter((action) => ICONS[action.key]);
  if (disabled || sliding.length === 0) return <>{children}</>;

  const surveyActions = Object.assign(
    sliding.map(({ key, label, danger, reason, run }) => ({
      key,
      label,
      icon: ICONS[key],
      danger,
      reason: reason ?? null,
      onSelect: () => run(),
    })),
    lead ? { lead } : {},
  );
  const explain = (event: MouseEvent<HTMLElement>) => {
    const key = (event.target as HTMLElement).closest<HTMLElement>("[data-swipe-action]")?.dataset.swipeAction;
    const reason = key && sliding.find((action) => action.key === key)?.reason;
    if (reason) onExplain?.(reason);
  };
  return (
    <SurveySwipeActionsRow actions={surveyActions} data-swipe-row="" onClickCapture={explain}>
      {children}
    </SurveySwipeActionsRow>
  );
}
