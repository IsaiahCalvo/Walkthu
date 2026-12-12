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

// A text field or drop-down in Home, Settings and Templates, as Survey's
// (KAL-810): an edge line on the panel; under the mouse it takes the hover
// tint, and while it has focus the line turns caption grey and the field one
// step up (raised-2). Never coral: Survey's owner ruled no accent on a field.
// The border and the tints live here, not in an inline style, which would
// beat them; the tints are inset shadows so they sit over an inline fill.
const FIELD_BASE =
  "border border-[var(--edge)] outline-none transition-[border-color,box-shadow] duration-[var(--motion-state)] ease-[var(--ease-state)] disabled:cursor-not-allowed disabled:border-[var(--border-1)] disabled:text-[var(--text-muted)]";
// Only a field you can type in reacts: a read-only one (a copy-me link, the
// account email) or a disabled one stays still.
// The focus step alone, for a field elsewhere that keeps its own size, edge
// and fill (the floor rail, the sign-in card, the guest name): the line turns
// caption grey and the field steps up to raised-2. Never the accent.
export const FIELD_FOCUS =
  "[&:read-write:focus]:border-[var(--text-muted)] [&:read-write:focus]:shadow-[inset_0_0_0_100px_var(--bg-elev-3)]";
export const FIELD = `${FIELD_BASE} placeholder:text-[var(--text-muted)] disabled:placeholder:text-[var(--text-off)] [&:read-write:hover]:shadow-[inset_0_0_0_100px_var(--state-hover)] ${FIELD_FOCUS}`;
// Browsers count every <select> as read-only, so a drop-down keys off
// enabled instead.
export const SELECT_FIELD = `${FIELD_BASE} enabled:hover:shadow-[inset_0_0_0_100px_var(--state-hover)] focus:border-[var(--text-muted)]`;

// Survey's buttons (KAL-789): 6px corners, semibold words, an 11px icon (KAL-810).
// sm is Survey's 28px page-head and dialog-footer button, md a 32px button
// for a roomier form, xs a 24px button in a card's own head. A ghost button is an edge
// line on whatever sits behind it; the coral one is the page's one main
// action; the red one deletes. globals.css gives each its hover and press.
// Disabled, as Survey: the words fade to --disabled-ink, and a filled
// button drops its fill for the panel's (KAL-810).
// Each size is one class list, so no two heights or paddings ever fight.
type ButtonKind = "ghost" | "word" | "primary" | "danger" | "danger-outline" | "accent-outline";
type ButtonSize = "xs" | "sm" | "md";
const BUTTON_SHAPE =
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] border font-semibold leading-none disabled:cursor-not-allowed disabled:text-[var(--disabled-ink)] [&_svg]:h-[11px] [&_svg]:w-[11px]";
const BUTTON_SIZE: Record<ButtonSize, string> = {
  xs: "h-6 min-w-6 px-1.5 text-[11px] pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] pointer-coarse:px-2.5 pointer-coarse:text-[12px] max-md:h-auto max-md:min-h-[44px] max-md:min-w-[44px] max-md:px-2.5 max-md:text-[12px]",
  sm: "h-7 px-2 text-[11px] pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:px-3 pointer-coarse:text-[13px] max-md:h-auto max-md:min-h-[44px] max-md:px-3 max-md:text-[13px]",
  md: "h-8 px-3 text-[12px] pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:text-[13px] max-md:h-auto max-md:min-h-[44px] max-md:text-[13px]",
};
const BUTTON_KIND: Record<ButtonKind, string> = {
  ghost: "border-[var(--edge)] text-[var(--ink)] disabled:border-[var(--border-1)]",
  /** Survey's quiet word (btn ghost): no box, grey words that brighten on hover. */
  word: "border-transparent bg-transparent text-[var(--text-secondary)] enabled:hover:text-[var(--ink)]",
  primary: "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)] disabled:border-[var(--border-1)] disabled:bg-[var(--bg-elev-1)]",
  danger: "border-[var(--danger-fill)] bg-[var(--danger-fill)] text-[var(--on-destructive)] disabled:border-[var(--border-1)] disabled:bg-[var(--bg-elev-1)]",
  "danger-outline": "border-[var(--danger-text)] text-[var(--danger-text)] disabled:border-[var(--border-1)]",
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

/** Home's list columns: thumbnail, name, status, nodes, photos, audio, last edited, menu. */
export const LIST_COLUMNS =
  "grid-cols-[88px_minmax(0,1fr)_88px_64px_64px_64px_88px_44px] max-sm:grid-cols-[72px_minmax(0,1fr)_44px]";
/** The same list beside the Preview pane: nodes, photos and audio step aside
 * (the pane shows them), so the name keeps its room. */
export const LIST_COLUMNS_PREVIEW = "md:grid-cols-[88px_minmax(0,1fr)_88px_88px_44px]";
