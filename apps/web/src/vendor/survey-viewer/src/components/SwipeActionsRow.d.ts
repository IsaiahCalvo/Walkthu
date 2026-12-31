import type { HTMLAttributes, ReactNode } from "react";

// Walkthru's types for Survey's SwipeActionsRow.jsx (copied byte for byte by scripts/sync-survey-viewer.mjs).
type SurveySwipeAction = {
  key: string;
  label: string;
  icon: string;
  danger?: boolean;
  reason?: string | null;
  onSelect: (anchor?: HTMLElement) => unknown;
};
export default function SwipeActionsRow(
  props: HTMLAttributes<HTMLElement> & {
    children?: ReactNode;
    /** The list may carry `lead`, the action that slides in from the left. */
    actions: SurveySwipeAction[] & { lead?: string };
    label?: string;
    disabled?: boolean;
  },
): ReactNode;
