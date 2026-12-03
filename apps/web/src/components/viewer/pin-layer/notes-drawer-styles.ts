// NotesDrawer right rail styles.

export const DRAWER_OUTER_CLASS =
  "pointer-events-auto absolute inset-y-0 right-0 z-[50] flex flex-col overflow-hidden border-l border-[var(--border-1)] bg-[var(--bg-chrome)] text-[var(--text-primary)] shadow-[-8px_0_24px_rgba(0,0,0,0.25)] transition-[width] duration-[var(--motion-panel)] ease-[var(--ease-out)]";

export const DRAWER_OPEN_CLASS = "w-[300px]";
export const DRAWER_CLOSED_CLASS = "w-[82px]";

export const DRAWER_HEAD_CLASS =
  "flex h-10 w-full shrink-0 items-center gap-1.5 border-b border-[var(--border-1)] px-2 text-left transition-colors hover:bg-[var(--bg-elev-1)]";

export const DRAWER_TITLE_CLASS =
  "text-[12px] font-semibold leading-none text-[var(--text-primary)]";

export const DRAWER_CLOSE_BTN_CLASS =
  "flex h-4 w-4 shrink-0 items-center justify-center text-[var(--text-secondary)]";

export const DRAWER_BODY_CLASS = "min-w-0 flex-1 overflow-x-hidden overflow-y-auto";
