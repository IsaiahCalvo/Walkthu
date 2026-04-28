// PinSidebar slide-in panel styles — light surface, 380px from right edge.

export const SIDEBAR_OUTER_CLASS =
  "fixed top-0 right-0 z-[50] h-full w-[380px] bg-[var(--surface-card)] text-[var(--text-on-surface)] shadow-[-10px_0_40px_rgba(0,0,0,0.3)] border-l-[1px] border-[var(--divider-on-surface)] transition-transform duration-[250ms] ease-out flex flex-col";

export const SIDEBAR_OPEN_CLASS = "translate-x-0";
export const SIDEBAR_CLOSED_CLASS = "translate-x-full";

export const SIDEBAR_HEAD_CLASS =
  "sticky top-0 z-10 flex items-center gap-2 px-4 py-4 bg-[var(--surface-card)] border-b-[1px] border-[var(--divider-on-surface)]";

export const SIDEBAR_TITLE_INPUT_CLASS =
  "flex-1 min-w-0 bg-transparent border-none outline-none text-[15px] font-semibold leading-[1.2] text-[var(--text-on-surface)] placeholder:text-[var(--text-on-surface-muted)]";

export const SIDEBAR_HEAD_BTN_CLASS =
  "flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)] transition-colors";

export const SIDEBAR_BODY_CLASS =
  "flex-1 overflow-y-auto flex flex-col";

export const SIDEBAR_SECTION_CLASS =
  "flex flex-col gap-2 px-4 py-4 border-b-[1px] border-[var(--divider-on-surface-quiet)]";

export const SIDEBAR_SECTION_EYEBROW_CLASS =
  "text-[12px] font-semibold uppercase tracking-[0.5px] text-[var(--text-on-surface-muted)]";
