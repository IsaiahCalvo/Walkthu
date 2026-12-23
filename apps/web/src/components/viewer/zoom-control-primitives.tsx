import type { ReactNode } from "react";
import type { FitMode } from "./zoom-controls-model";

export function FitIcon({ mode }: { mode: FitMode }) {
  const stroke = {
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 1.5,
  };

  if (mode === "fit-width") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5">
        <rect x="4" y="5" width="16" height="14" rx="1.5" {...stroke} />
        <path d="M7 12h10M7 12l3-3M7 12l3 3M17 12l-3-3M17 12l-3 3" {...stroke} />
      </svg>
    );
  }

  if (mode === "fit-height") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5">
        <rect x="5" y="4" width="14" height="16" rx="1.5" {...stroke} />
        <path d="M12 7v10M12 7l-3 3M12 7l3 3M12 17l-3-3M12 17l3-3" {...stroke} />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5">
      <rect x="6" y="3" width="12" height="18" rx="1.5" {...stroke} />
      <path d="M9 7h6M9 11h6M9 15h4" {...stroke} />
    </svg>
  );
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

const CHEVRONS = {
  up: "M18 15L12 9L6 15",
  down: "M6 9L12 15L18 9",
  left: "M15 18L9 12L15 6",
  right: "M9 18L15 12L9 6",
  plus: "M12 5V19M5 12H19",
  minus: "M5 12H19",
} as const;

export function RailGlyph({ name, size = 14 }: { name: keyof typeof CHEVRONS; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={CHEVRONS[name]} />
    </svg>
  );
}

export function RailDivider({ railOpen }: { railOpen: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={railOpen ? "h-8 w-px bg-[var(--border-2)]" : "my-1 h-px w-6 bg-[var(--surface-3)]"}
    />
  );
}
