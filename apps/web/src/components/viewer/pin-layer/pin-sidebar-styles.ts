// PinSidebar slide-in panel styles — light surface, 380px from right edge.

// 03.5-09 polish: switched from `fixed top-0 right-0 h-full` to
// `absolute inset-y-0 right-0` so the sidebar inherits the canvas
// viewport's vertical bounds (it portals into #viewer-pin-sidebar-root,
// which is `absolute inset-y-0 right-0` inside the canvas container).
// `pointer-events-auto` is required because the portal parent is
// `pointer-events-none` (so the canvas underneath the strip stays
// clickable when the sidebar is closed/translated off-screen).
// Its portal root already sits left of the right rail; on a phone the
// sidebar fills the space between the two 48 px rails.
// On a phone it is a bottom sheet, as Survey's (KAL-945 M7): Survey's sheet
// height (55% of the page, never over it less 48px), 16px top corners, the
// edge grey along its top, the sheet's upward shadow, a grab handle
// (pin-sidebar-panel.tsx), and it rises in 260ms and leaves in 220ms on the
// iOS sheet curve. On a desk it floats on the popover shadow.
export const SIDEBAR_OUTER_CLASS =
  "pointer-events-auto absolute inset-y-0 right-0 z-[50] w-[380px] max-w-[calc(100vw-var(--notes-rail-width,0px))] phone:top-auto phone:inset-x-0 phone:bottom-0 phone:h-[55%] phone:max-h-[calc(100%-48px)] phone:w-full phone:rounded-t-[16px] phone:border-l-0 phone:border-t phone:border-t-[var(--edge)] phone:shadow-[var(--shadow-sheet)] phone:pb-[env(safe-area-inset-bottom,0px)] bg-[var(--surface-card)] text-[var(--text-on-surface)] shadow-[var(--shadow-popover)] border-l-[1px] border-[var(--divider-on-surface)] transition-transform duration-[var(--motion-panel)] ease-[var(--ease-out)] phone:ease-[var(--ease-sheet)] flex flex-col";

export const SIDEBAR_OPEN_CLASS = "translate-x-0 phone:translate-y-0 phone:duration-[260ms]";
export const SIDEBAR_CLOSED_CLASS = "translate-x-full phone:translate-x-0 phone:translate-y-full phone:duration-[220ms]";

export const SIDEBAR_HEAD_CLASS =
  "sticky top-0 z-10 flex h-8 shrink-0 items-center pointer-coarse:min-h-11 gap-2 px-4 py-0 bg-[var(--surface-card)] border-b-[1px] border-[var(--divider-on-surface)]";

// Survey's scale: 13/600 in a side panel, 16/700 as a phone sheet's title
// (16px also keeps iOS from zooming the page when it takes focus).
export const SIDEBAR_TITLE_INPUT_CLASS =
  "flex-1 min-w-0 bg-transparent border-none outline-none text-[13px] font-semibold leading-[1.2] phone:text-[16px] phone:font-bold text-[var(--text-on-surface)] placeholder:text-[var(--text-on-surface-muted)]";

export const SIDEBAR_HEAD_BTN_CLASS =
  "flex h-7 w-7 shrink-0 items-center pointer-coarse:h-11 pointer-coarse:w-11 justify-center rounded-md text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)] transition-colors";

export const SIDEBAR_BODY_CLASS =
  "flex-1 overflow-y-auto flex flex-col";

export const SIDEBAR_SECTION_CLASS =
  "flex flex-col gap-2 px-4 py-2 border-b-[1px] border-[var(--divider-on-surface-quiet)]";

// Section heads are 12px 600 muted words in sentence case, never tracked
// capitals (Survey docs/DESIGN-GUIDE.md, noTrackedCapitals).
export const SIDEBAR_SECTION_EYEBROW_CLASS =
  "text-[12px] font-semibold text-[var(--text-on-surface-muted)]";

/** The phone sheet's grab handle row: a 36x4 bar in the edge grey. */
export const SIDEBAR_HANDLE_CLASS =
  "hidden phone:flex h-5 shrink-0 cursor-grab items-center justify-center before:h-1 before:w-9 before:rounded-[2px] before:bg-[var(--edge)] before:content-['']";
