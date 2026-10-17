import { SurveyIcon } from "./survey/SurveyIcon";
import type { FitMode } from "./zoom-controls-model";

export function FitIcon({ mode }: { mode: FitMode }) {
  return <SurveyIcon name={mode === "fit-width" ? "fitWidth" : mode === "fit-height" ? "fitHeight" : "fitPage"} size={14} />;
}

export function PageChevron({ direction }: { direction: "back" | "forward" }) {
  return (
    <svg
      viewBox="0 0 12 12"
      aria-hidden="true"
      className="h-3 w-3"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
    >
      {direction === "back" ? (
        <path d="M7.5 2.5 4 6l3.5 3.5" />
      ) : (
        <path d="M4.5 2.5 8 6 4.5 9.5" />
      )}
    </svg>
  );
}

export function RailDivider({ railOpen }: { railOpen: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={
        railOpen
          ? "h-8 w-px bg-[var(--border-2)]"
          : "h-px w-8 bg-[var(--border-2)]"
      }
    />
  );
}
