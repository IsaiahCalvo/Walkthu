// TipTap toolbar + editor class fragments — light surface.

// Phase 03.5-03 (D-11): the toolbar row is the same shell across all three
// loadouts; loadout-specific layout differences (e.g. spacer that pushes Done
// to the right edge in non-default loadouts) are achieved by per-button class
// fragments below + the row's flex layout.
// Density-aware height: full-density (sidebar/drawer) keeps the original 32px
// row, compact (popup) drops to 18px per the 03.5-09 popup polish so the
// notes section sits flush with the popup card. Both heights are appended by
// `tiptap-toolbar.tsx` based on the `density` prop.
// The full toolbar wraps in a narrow panel. On a phone it is one row that
// scrolls, its right edge fading so the tools past it are not missed. The
// compact toolbar scrolls on touch.
export const TIPTAP_TOOLBAR_CLASS =
  "flex shrink-0 items-center gap-1 px-1 border-b-[1px] border-[var(--divider-on-surface-quiet)] pointer-coarse:justify-start pointer-coarse:overflow-x-auto phone:justify-start phone:overflow-x-auto";

// On a touch screen or a phone both rows grow to fit 44px buttons (KAL-797:
// the popup's buttons measured 17x24 on iPad; #684: 36px was still short of
// the 44px a finger needs).
export const TIPTAP_TOOLBAR_HEIGHT_FULL = "min-h-8 min-w-0 flex-wrap phone:flex-nowrap phone:pr-6 phone:[mask-image:linear-gradient(to_right,black_calc(100%-32px),transparent)] py-0.5 pointer-coarse:min-h-12 phone:min-h-12";
export const TIPTAP_TOOLBAR_HEIGHT_COMPACT = "h-[18px] pointer-coarse:h-12 phone:h-12";

// Phase 03.5-03 (D-11): per-loadout modifier classes. They primarily exist so
// the manual smoke can target the right toolbar via `[data-loadout="..."]` and
// so future visual differentiation (background tint, etc.) has a clean hook.
export const TIPTAP_TOOLBAR_LOADOUT_DEFAULT_CLASS = "";
export const TIPTAP_TOOLBAR_LOADOUT_TABLE_CLASS = "";
export const TIPTAP_TOOLBAR_LOADOUT_DRAW_CLASS = "";

export const TIPTAP_TOOLBAR_BTN_CLASS =
  "flex h-6 w-6 shrink-0 items-center justify-center rounded text-[11px] font-semibold text-[var(--text-on-surface-muted)] transition-colors hover:bg-[var(--surface-hover-strong)] pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:text-[13px] phone:h-11 phone:w-11 phone:text-[13px]";

export const TIPTAP_TOOLBAR_BTN_ACTIVE_CLASS =
  "bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent)]!";

// Phase 03.5-03 (D-11): placeholder slot button for the image / video / draw
// entries that get fully wired in Plans 04 / 05 / 07. Visually slightly muted
// so the user can distinguish "feature lit up" vs "feature stubbed" during the
// 03.5 manual smoke.
export const TIPTAP_TOOLBAR_BTN_SLOT_CLASS =
  "flex h-6 w-6 shrink-0 items-center justify-center rounded text-[11px] text-[var(--text-on-surface-quiet)] opacity-60 pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:text-[13px] phone:h-11 phone:w-11 phone:text-[13px]";

// Phase 03.5-03 (D-11): the Done button that returns Table/Draw loadouts to
// Default. Discretion: text "Done" — cleaner than an icon in a small toolbar.
// `ml-auto` pushes it to the right edge of the row.
export const TIPTAP_TOOLBAR_DONE_BTN_CLASS =
  "ml-auto flex h-6 items-center px-2 rounded text-[11px] font-semibold text-[var(--text-on-surface)] bg-[var(--surface-hover)] hover:bg-[var(--surface-hover-strong)] pointer-coarse:h-11 pointer-coarse:px-3 pointer-coarse:text-[13px] phone:h-11 phone:px-3 phone:text-[13px]";

// 03.5-09 polish round 6: tighter prose padding (px-3 py-2 → px-2 py-1).
// Used by both compact (popup) and full (sidebar/drawer) — the few extra px
// the sidebar loses in padding aren't noticeable on its 380px-wide canvas.
export const TIPTAP_EDITOR_PROSE_CLASS =
  "prose-sm max-w-none focus:outline-none px-2 pt-0 pb-1 text-[13px] leading-[1.5] text-[var(--text-on-surface)]";

export const TIPTAP_EDITOR_COMPACT_MIN_H = "min-h-[80px]";    // popup
// Leave room to type when the editor is empty, scaled down for short screens.
export const TIPTAP_EDITOR_FULL_MIN_H = "min-h-[min(160px,35dvh)]";

// For a keyboard user only: after a press the caret says where you type, and
// the line read as a stray rule across the foot of the card.
export const TIPTAP_EDITOR_FOCUS_UNDERLINE_CLASS =
  "border-b-[1px] border-transparent [[data-focus-ring=keyboard]_&]:focus-within:border-[var(--text-muted)]";

// Phase 03.5 Plan 04 (D-14, D-15) — image NodeView class fragments. The
// global CSS rules for `.ProseMirror [data-type="block-image"]` live in
// globals.css alongside the rest of the editor extension styles (Plan 02
// added that block). The class strings exported here are consumed by the
// numeric-width-input button + input wrappers inside `tiptap-image-node.tsx`.
export const TIPTAP_IMAGE_WIDTH_INPUT_CLASS =
  "inline-block mt-1 px-1.5 py-[2px] bg-[var(--surface-section)] border-[1px] border-[var(--divider-on-surface-quiet)] rounded text-[11px] text-[var(--text-on-surface-muted)]";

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
//
// Phase 03.5 Plan 05 (D-10) — same pattern: the responsive iframe wrapper for
// `@tiptap/extension-youtube` (selector `.ProseMirror [data-youtube-video]`)
// lives in globals.css next to the `[data-type="block-image"]` rules. No
// Tailwind class fragment lives here — TipTap renders the wrapper element
// directly and the CSS targets it via attribute selector.

