import { SurveyIcon } from "./survey/SurveyIcon";
import type { FitMode } from "./zoom-controls-model";

export function FitIcon({ mode }: { mode: FitMode }) {
  return <SurveyIcon name={mode === "fit-width" ? "fitWidth" : mode === "fit-height" ? "fitHeight" : "fitPage"} size={14} />;
}

export function PageChevron({ direction, vertical = false }: { direction: "back" | "forward"; vertical?: boolean }) {
  return <SurveyIcon name={vertical ? direction === "back" ? "chevronUp" : "chevronDown" : direction === "back" ? "chevronLeft" : "chevronRight"} size={14} />;
}

export function RailDivider({ railOpen }: { railOpen: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={
        railOpen
          ? "h-8 w-px bg-[var(--border-2)]"
          : "my-1 h-px w-6 bg-[var(--border-2)]"
      }
    />
  );
}
