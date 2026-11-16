// Confirm dialog class fragments — light surface palette.

export const CONFIRM_DIALOG_CLASS =
  "fixed left-1/2 top-1/2 w-[360px] max-w-[90vw] -translate-x-1/2 -translate-y-1/2 rounded-[12px] bg-[var(--surface-card)] text-[var(--text-on-surface)] shadow-[0_10px_40px_rgba(0,0,0,0.4)] backdrop:bg-[rgba(15,17,21,0.85)] backdrop:backdrop-blur-md";

export const CONFIRM_HEAD_CLASS =
  "flex items-center justify-between gap-3 px-5 pt-5 pb-3 border-b-[1px] border-[var(--divider-on-surface)]";

export const CONFIRM_TITLE_CLASS = "text-[15px] font-semibold leading-[1.2]";

export const CONFIRM_CLOSE_BTN_CLASS =
  "flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)] transition-colors";

export const CONFIRM_BODY_CLASS =
  "px-5 py-4 text-[13px] leading-[1.5] text-[var(--text-on-surface)]";

export const CONFIRM_FOOTER_CLASS =
  "flex justify-end gap-3 px-5 pt-3 pb-5";

export const CONFIRM_DELETE_BTN_CLASS =
  "rounded-md bg-[var(--destructive)] px-4 py-2 text-[13px] font-semibold text-[var(--on-destructive)] transition-colors hover:brightness-110";

export const CONFIRM_KEEP_BTN_CLASS =
  "rounded-md border border-[var(--divider-on-surface)] bg-transparent px-4 py-2 text-[13px] font-semibold text-[var(--text-on-surface)] transition-colors hover:bg-[var(--surface-hover)]";
