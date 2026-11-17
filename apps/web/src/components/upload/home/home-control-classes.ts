// Suite rules (KAL-657): the chosen item takes the app's one selected fill.
// Hover and press tints come from the shared rule in globals.css (an inset
// shadow on every button, off for a chosen one's hover), so these add none
// of their own: a second tint would make a darker hover than the rest.
// Shared by the Home index, its side menu, Settings and Templates.
export const PICK_ON = "cursor-default bg-[var(--accent-bg)] text-[var(--ink)]";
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
