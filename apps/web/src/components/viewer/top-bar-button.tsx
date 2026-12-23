/**
 * A top bar icon button, the size and states of Survey's chrome controls:
 * 28px square, 6px corners, a 16px glyph, no plate on hover: the glyph
 * grows to 108% and tightens to 92% on press. Turned on, the glyph is coral on
 * no fill (Survey's pinned tools button, SUITE-RULES "Where things sit").
 * Shared by the toolbar's tools so the two can't drift apart.
 */
import { GLYPH_MOTION } from "./side-rail-look";

export const TOP_BAR_BUTTON =
  `${GLYPH_MOTION} flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-2)] transition-[color] duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--text-1)] data-[active=true]:text-[var(--accent)] data-[active=true]:hover:text-[var(--accent)] aria-pressed:hover:text-[var(--accent)] aria-pressed:text-[var(--accent)] disabled:cursor-not-allowed disabled:text-[var(--disabled-ink)] phone:h-11 phone:w-11 pointer-coarse:h-11 pointer-coarse:w-11`;
