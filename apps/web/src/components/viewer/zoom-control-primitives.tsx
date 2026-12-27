import { SuiteIcon } from "@/components/ui/suite-icon";
import {
  iconChevronDown,
  iconChevronLeft,
  iconChevronRight,
  iconChevronUp,
  iconFitHeight,
  iconFitPage,
  iconFitWidth,
  iconMinus,
  iconPlus,
} from "@/vendor/survey-look/suiteIcons";
import type { ReactNode } from "react";
import type { FitMode } from "./zoom-controls-model";

export const FIT_ICONS = {
  "fit-page": iconFitPage,
  "fit-width": iconFitWidth,
  "fit-height": iconFitHeight,
} as const;

export function FitIcon({ mode }: { mode: FitMode }) {
  return <SuiteIcon icon={FIT_ICONS[mode as keyof typeof FIT_ICONS] ?? iconFitPage} className="h-3.5 w-3.5" />;
}

/** A button at the foot of the right rail: Survey's 24px box, 6px corners. */
export const RAIL_BUTTON =
  "flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-2)] phone:h-11 phone:w-11 pointer-coarse:h-11 pointer-coarse:w-11 transition-[color,background-color] duration-[var(--motion-state)] ease-[var(--ease-state)] enabled:hover:bg-[var(--hover)] enabled:hover:text-[var(--text-1)] enabled:active:bg-[var(--pressed)] active:transition-none disabled:cursor-not-allowed disabled:text-[var(--disabled-ink)]";

/** A value in the foot you can click to type over: Survey's 20px field box. */
export const RAIL_VALUE =
  "box-content inline-flex h-5 shrink-0 items-center justify-center rounded-[6px] px-0.5 leading-none tabular-nums pointer-coarse:h-11 pointer-coarse:min-w-11";

/**
 * A slot as wide as the widest value it will show, so the rail never moves as
 * the number grows and the field opens exactly where the value was.
 */
export function FooterSlot({ widest, children }: { widest: string; children: ReactNode }) {
  return (
    <span className="relative inline-grid shrink-0 items-center self-stretch whitespace-nowrap">
      <span aria-hidden="true" className="invisible [grid-area:1/1]">{widest}</span>
      {children}
    </span>
  );
}

const RAIL_GLYPHS = {
  up: iconChevronUp,
  down: iconChevronDown,
  left: iconChevronLeft,
  right: iconChevronRight,
  plus: iconPlus,
  minus: iconMinus,
} as const;

export function RailGlyph({ name, size = 14 }: { name: keyof typeof RAIL_GLYPHS; size?: number }) {
  return <SuiteIcon icon={RAIL_GLYPHS[name]} size={size} />;
}

export function RailDivider({ railOpen }: { railOpen: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={railOpen ? "h-8 w-px bg-[var(--border-2)]" : "my-1 h-px w-6 bg-[var(--surface-3)]"}
    />
  );
}
