// TipTap toolbar + editor class fragments — light surface.

export const TIPTAP_TOOLBAR_CLASS =
  "flex items-center gap-1 h-8 px-1 border-b-[1px] border-[var(--divider-on-surface-quiet)]";

export const TIPTAP_TOOLBAR_BTN_CLASS =
  "flex h-6 w-6 items-center justify-center rounded text-[11px] font-semibold text-[var(--text-on-surface-muted)] transition-colors hover:bg-[var(--surface-hover-strong)]";

export const TIPTAP_TOOLBAR_BTN_ACTIVE_CLASS =
  "bg-[var(--accent)] text-white hover:bg-[var(--accent)]";

export const TIPTAP_EDITOR_PROSE_CLASS =
  "prose-sm max-w-none focus:outline-none px-3 py-2 text-[13px] leading-[1.5] text-[var(--text-on-surface)]";

export const TIPTAP_EDITOR_COMPACT_MIN_H = "min-h-[80px]";    // popup
// Plan 03-09: full-density expands to fill its parent's vertical space so the
// 1-note experience (click-anywhere-to-type) covers the whole drawer body.
// `h-full` ensures the editor's contenteditable is the click target everywhere
// below the toolbar, not just where the text lives.
export const TIPTAP_EDITOR_FULL_MIN_H = "min-h-[160px] h-full";       // sidebar / drawer

export const TIPTAP_EDITOR_FOCUS_UNDERLINE_CLASS =
  "border-b-[1px] border-transparent focus-within:border-[var(--accent)]";

// TipTap's Placeholder extension emits `data-placeholder` on empty nodes.
// The `is-editor-empty:before` variant matches TipTap's class.
// If Tailwind v4 doesn't define this variant, a globals.css rule covers it instead.
export const TIPTAP_PLACEHOLDER_CLASS =
  "is-editor-empty:before:content-[attr(data-placeholder)] is-editor-empty:before:text-[var(--text-on-surface-quiet)] is-editor-empty:before:italic is-editor-empty:before:float-left is-editor-empty:before:h-0 is-editor-empty:before:pointer-events-none";

// Phase 03.5 Plan 02 Task 3 — global CSS rules for the new TipTap extensions
// (tables, task lists, highlight, listStyle markers) live in `globals.css`,
// scoped to `.ProseMirror` so they only apply inside the editor. See globals.css
// "Phase 03.5-02 — TipTap extension surfaces" block for the rule set.
//
// CSS classes consumed by D-04/D-08/D-09/D-16a render via element selectors
// (table, mark, ul[data-type="taskList"]) so no Tailwind class fragments are
// needed here — TipTap's HTML output drives the CSS directly.
//
// Listed here as a marker comment so future style consolidation reviewers find
// the editor-styles file complete: the visual-surface rules for these
// extensions are intentionally global, not Tailwind class strings.

