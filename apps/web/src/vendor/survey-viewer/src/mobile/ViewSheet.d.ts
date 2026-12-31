// Walkthru's types for Survey's ViewSheet.jsx (copied byte for byte by scripts/sync-survey-viewer.mjs).
import type { JSX, ReactNode } from "react";
export type SurveyFit = "fitPage" | "fitWidth" | "fitHeight";
export default function ViewSheet(props: {
  open: boolean;
  onClose: () => void;
  percent: number;
  /** The switches; none on a page that is only for viewing. */
  toggles?: ReactNode;
  api: {
    zoomMode: SurveyFit | "manual";
    handleZoomModeSelect: (mode: SurveyFit) => void;
    setZoomPercent: (percent: number, options?: { animate?: boolean }) => void;
  } | null;
}): JSX.Element;
