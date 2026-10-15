// PinSidebar slide-in panel styles — light surface, 380px beside the workspace rail.

// The portal fills the canvas wrapper, which excludes the floor rail. Keep the
// panel beside the workspace rail and cap it to the remaining width on mobile.
// `pointer-events-auto` is required because the portal parent is
// `pointer-events-none` (so the canvas underneath the strip stays
// clickable when the sidebar is closed/translated off-screen).
export const SIDEBAR_MAX_WIDTH = "max(0px, calc(100% - var(--notes-rail-width, 0px)))";
export const SIDEBAR_RESERVED_WIDTH = `calc(min(380px, ${SIDEBAR_MAX_WIDTH}) + var(--notes-rail-width, 0px))`;

export const SIDEBAR_OUTER_CLASS =
  "pointer-events-auto absolute inset-y-0 right-[var(--notes-rail-width,0px)] z-[50] w-[380px] bg-[var(--surface-card)] text-[var(--text-on-surface)] shadow-[-10px_0_40px_rgba(0,0,0,0.3)] border-l-[1px] border-[var(--divider-on-surface)] transition-[transform,right] duration-[250ms] ease-out flex flex-col";

export const SIDEBAR_OPEN_CLASS = "translate-x-0";
export const SIDEBAR_CLOSED_CLASS = "translate-x-full";

export const SIDEBAR_HEAD_CLASS =
  "sticky top-0 z-10 flex h-8 items-center gap-2 px-4 py-0 bg-[var(--surface-card)] border-b-[1px] border-[var(--divider-on-surface)]";

export const SIDEBAR_TITLE_INPUT_CLASS =
  "flex-1 min-w-0 bg-transparent border-none outline-none text-[15px] font-semibold leading-[1.2] text-[var(--text-on-surface)] placeholder:text-[var(--text-on-surface-muted)]";

export const SIDEBAR_HEAD_BTN_CLASS =
  "flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)] transition-colors";

export const SIDEBAR_BODY_CLASS =
  "flex-1 overflow-y-auto flex flex-col";

export const SIDEBAR_SECTION_CLASS =
  "flex flex-col gap-2 px-4 py-2 border-b-[1px] border-[var(--divider-on-surface-quiet)]";

export const SIDEBAR_SECTION_EYEBROW_CLASS =
  "text-[12px] font-semibold uppercase tracking-[0.5px] text-[var(--text-on-surface-muted)]";
