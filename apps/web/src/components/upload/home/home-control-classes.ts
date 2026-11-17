// Suite rules (KAL-657): the chosen item takes the app's one selected fill.
// Hover and press tints come from the shared rule in globals.css (an inset
// shadow on every button, off for a chosen one's hover), so these add none
// of their own: a second tint would make a darker hover than the rest.
// Shared by the Home index, its side menu, Settings and Templates.
// Chosen is raised-2 with full-strength words, as Survey's chosen row is
// (KAL-789): the coral wash read as a second accent beside the coral button.
export const PICK_ON = "cursor-default bg-[var(--bg-elev-3)] text-[var(--ink)]";
export const PICK_OFF = "cursor-pointer text-[var(--ink-muted)] hover:text-[var(--ink)]";
export const GHOST = "cursor-pointer disabled:cursor-not-allowed";

// A text field or drop-down in Home, Settings and Templates: a line that
// firms up under the mouse and turns coral while it has focus. The border
// lives here, not in an inline style, which would beat the hover and focus.
const FIELD_BASE =
  "border border-[var(--rule-strong)] outline-none transition-[border-color,box-shadow] duration-[var(--motion-state)] ease-[var(--ease-state)] disabled:cursor-not-allowed disabled:opacity-60";
// Only a field you can type in reacts: a read-only one (a copy-me link, the
// account email) or a disabled one stays still.
export const FIELD = `${FIELD_BASE} [&:read-write:hover]:border-[var(--edge)] [&:read-write:focus]:border-[var(--accent)]`;
// Browsers count every <select> as read-only, so a drop-down keys off
// enabled instead, and takes the hover tint as a shadow so it sits over the
// fill a component sets inline.
export const SELECT_FIELD = `${FIELD_BASE} enabled:hover:border-[var(--edge)] focus:border-[var(--accent)] enabled:hover:shadow-[inset_0_0_0_100px_var(--state-hover)]`;

// Survey's buttons (KAL-789): 6px corners, semibold words, an icon at 14px.
// sm is Survey's 28px page-head button, md its 32px dialog and Settings
// button, xs a 24px button in a card's own head. A ghost button is an edge
// line on whatever sits behind it; the coral one is the page's one main
// action; the red one deletes. globals.css gives each its hover and press.
// Each size is one class list, so no two heights or paddings ever fight.
type ButtonKind = "ghost" | "primary" | "danger" | "danger-outline" | "accent-outline";
type ButtonSize = "xs" | "sm" | "md";
const BUTTON_SHAPE =
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] border font-semibold leading-none disabled:cursor-not-allowed disabled:opacity-55 [&_svg]:h-3.5 [&_svg]:w-3.5";
const BUTTON_SIZE: Record<ButtonSize, string> = {
  xs: "h-6 min-w-6 px-1.5 text-[11px]",
  sm: "h-7 px-2 text-[11px] pointer-coarse:h-9 pointer-coarse:px-3 pointer-coarse:text-[13px]",
  md: "h-8 px-3 text-[12px] pointer-coarse:h-10 pointer-coarse:text-[13px]",
};
const BUTTON_KIND: Record<ButtonKind, string> = {
  ghost: "border-[var(--edge)] text-[var(--ink)]",
  primary: "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]",
  danger: "border-[var(--destructive)] bg-[var(--destructive)] text-[var(--on-destructive)]",
  "danger-outline": "border-[var(--danger-text)] text-[var(--danger-text)]",
  /** Survey's Sign in button: a coral line and coral words, no fill. */
  "accent-outline": "border-[var(--accent)] text-[var(--accent)]",
};
export function buttonClass(kind: ButtonKind = "ghost", size: ButtonSize = "sm"): string {
  return `${BUTTON_SHAPE} ${BUTTON_SIZE[size]} ${BUTTON_KIND[kind]}`;
}
export const BUTTON = buttonClass("ghost");
export const BUTTON_PRIMARY = buttonClass("primary");
export const BUTTON_DANGER = buttonClass("danger");

// A page title and its count, as Survey's Documents, Templates and Archive
// pages show them.
export const PAGE_TITLE = "text-[20px] font-bold leading-5 tracking-[-0.6px] text-[var(--ink)]";
export const PAGE_COUNT = "text-[12px] leading-[1.4] text-[var(--ink-muted)]";
// A column head or a small section label: sentence case, never mono capitals.
export const LABEL = "text-[11px] font-semibold leading-[1.4] text-[var(--ink-muted)]";
// The panel that holds a page's list: a card on the ground, as Survey's is.
export const PAGE_CARD = "rounded-[10px] border border-[var(--rule)] bg-[var(--paper)]";
