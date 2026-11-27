/**
 * A top bar icon button, the size and states of Survey's chrome controls:
 * 28px square, 6px corners, a 16px glyph. Turned on, the glyph is coral on
 * no fill (Survey's pinned tools button, SUITE-RULES "Where things sit").
 * Shared by the toolbar's tools so the two can't drift apart.
 */
export const TOP_BAR_BUTTON =
  "flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-2)] transition-[background-color,color] duration-150 ease-[cubic-bezier(0.33,1,0.68,1)] hover:bg-[var(--hover)] hover:text-[var(--text-1)] active:bg-[var(--pressed)] active:duration-0 data-[active=true]:text-[var(--accent)] aria-pressed:text-[var(--accent)] disabled:cursor-not-allowed disabled:text-[var(--text-off)] disabled:hover:bg-transparent max-sm:h-11 max-sm:w-11 pointer-coarse:h-11 pointer-coarse:w-11";
