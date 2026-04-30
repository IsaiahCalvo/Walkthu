// Phase 03.5-06 (D-01, D-03): icon row styles for the compact-mid popup stage.
// Mounts under <PopupHeader> in stage 2, replaces the persistent ghost buttons
// from the full stage. Surface tokens are NOT retuned here — feedback_dark_gray_ui.md
// retune is deferred to a future polish phase per Plan 06 Open Issue #1.

// 03.5-09 polish: tighter row padding (py-2 → py-1, px-3 → px-2) and
// justify-evenly for cleaner spacing now that the trash icon is gone.
export const ICON_ROW_CLASS =
  "flex items-center justify-evenly gap-1 px-2 py-1 border-t-[1px] border-[var(--divider-on-surface)]";

export const ICON_BTN_CLASS =
  "flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-on-surface)] hover:bg-[var(--surface-hover)] transition-colors";
