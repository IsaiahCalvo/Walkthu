// NotesDrawer slide-in panel styles — light surface, 360px from right edge.

export const DRAWER_OUTER_CLASS =
  "fixed top-0 right-0 z-[50] h-full w-[360px] bg-[var(--surface-card)] text-[var(--text-on-surface)] shadow-[-10px_0_40px_rgba(0,0,0,0.3)] border-l-[1px] border-[var(--divider-on-surface)] transition-transform duration-[250ms] ease-out flex flex-col";

export const DRAWER_OPEN_CLASS = "translate-x-0";
export const DRAWER_CLOSED_CLASS = "translate-x-full";

export const DRAWER_HEAD_CLASS =
  "sticky top-0 z-10 flex items-center justify-between gap-2 px-4 py-4 bg-[var(--surface-card)] border-b-[1px] border-[var(--divider-on-surface)]";

export const DRAWER_TITLE_CLASS =
  "text-[15px] font-semibold leading-[1.2] text-[var(--text-on-surface)]";

export const DRAWER_CLOSE_BTN_CLASS =
  "flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)] transition-colors";

export const DRAWER_BODY_CLASS = "flex-1 overflow-y-auto";
