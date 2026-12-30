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
// A phone draws the sm button at its 28px too, as Survey's: 11px words in a
// 44px box read as a square. .touch-hit gives a finger its 44px (globals.css).
// Each size is one class list, so no two heights or paddings ever fight.
type ButtonKind = "ghost" | "word" | "primary" | "danger" | "danger-outline" | "accent-outline";
type ButtonSize = "xs" | "sm" | "md";
const BUTTON_SHAPE =
  "touch-hit relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] border font-semibold leading-none disabled:cursor-not-allowed disabled:text-[var(--disabled-ink)] [&_svg]:h-[11px] [&_svg]:w-[11px]";
const BUTTON_SIZE: Record<ButtonSize, string> = {
  xs: "h-6 min-w-6 px-1.5 text-[11px] pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] pointer-coarse:px-2.5 pointer-coarse:text-[12px] phone:h-auto phone:min-h-[44px] phone:min-w-[44px] phone:px-2 phone:text-[11px]",
  sm: "h-7 px-2 text-[11px] pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:px-3 pointer-coarse:text-[13px] phone:h-7 phone:min-h-0 phone:px-2 phone:text-[11px]",
  md: "h-8 px-3 text-[12px] pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:text-[13px] phone:h-auto phone:min-h-[44px] phone:text-[13px]",
};
const BUTTON_KIND: Record<ButtonKind, string> = {
  ghost: "border-[var(--edge)] text-[var(--ink)] disabled:border-[var(--border-1)]",
  /** Survey's quiet word (btn ghost): no box, grey words that brighten on hover. */
  word: "border-transparent bg-transparent text-[var(--text-secondary)] enabled:hover:text-[var(--ink)]",
  // The edge steps with the fill, or a darker line stays round the hover.
  primary: "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)] enabled:hover:border-[var(--accent-hover)] enabled:active:border-[var(--accent-pressed)] disabled:border-[var(--border-1)] disabled:bg-[var(--bg-elev-1)]",
  danger: "border-[var(--danger-fill)] bg-[var(--danger-fill)] text-[var(--on-destructive)] enabled:hover:border-[var(--danger-hover)] enabled:active:border-[var(--danger-pressed)] disabled:border-[var(--border-1)] disabled:bg-[var(--bg-elev-1)]",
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

/** A button that stands on a page's card, off the page head: Survey's 36px on a phone. */
export const CARD_BUTTON = "phone:h-9! phone:min-h-9! phone:text-[12px]!";

// A page title and its count, as Survey's Documents, Templates and Archive
// pages show them.
export const PAGE_TITLE = "text-[20px] font-bold leading-5 tracking-[-0.6px] text-[var(--ink)]";
export const PAGE_COUNT = "text-[12px] leading-[1.4] text-[var(--ink-muted)]";
// A column head or a small section label: sentence case, never mono capitals.
export const LABEL = "text-[11px] font-semibold leading-[1.4] text-[var(--ink-muted)]";
// The panel that holds a page's list: a card on the ground, as Survey's is.
export const PAGE_CARD = "rounded-[10px] border border-[var(--rule)] bg-[var(--paper)]";

/**
 * Survey's page head (HubShell .header, KAL-907), the same on every Home
 * page so nothing moves between Documents, Projects and Templates: 12px
 * above, 8px below, the title and its controls 14px apart. The count sits
 * 6px under the title in a band that is always 22px tall, and the controls
 * (all 28px) sit 6px apart on one line; the search field gives way before
 * anything wraps.
 *
 * Survey lines the title up with its search box by baseline, and its search
 * box's baseline (the magnifier's foot) puts the title 3.5px under the
 * head's top padding: hub.css gives a head with no controls 15.5px instead
 * of 12px for the same reason. Walkthru's search box has another baseline,
 * so the title took less, and every card started about 3px higher than
 * Survey's (KAL-907). The title block takes those 3.5px itself, so the head
 * is Survey's 71.5px on every page, with or without controls: 15.5 + 20
 * title + 6 + 22 count band + 8.
 */
export const PAGE_HEAD = "flex shrink-0 items-start gap-[14px] px-[18px] pb-2 pt-3 desk:[@media(max-width:780px)]:flex-wrap desk:[@media(max-width:780px)]:gap-y-2";
/** The title and count block in PAGE_HEAD: Survey's 3.5px baseline drop. */
export const PAGE_HEAD_TITLE = "min-w-0 pt-[3.5px] phone:pt-0";
export const PAGE_HEAD_COUNT = `mt-1.5 flex h-[22px] items-center whitespace-nowrap ${PAGE_COUNT}`;
/** Survey never wraps the head on a desktop; only a window too narrow for
 * its controls (780px and under, Survey's hub.css, KAL-931 D14) lets the
 * controls take a second line, right-aligned, 8px under the title. */
export const PAGE_HEAD_ACTIONS = "ml-auto flex min-w-0 items-center gap-1.5 [@media(max-width:780px)]:flex-wrap [@media(max-width:780px)]:justify-end desk:[@media(max-width:780px)]:flex-[1_1_180px] desk:[@media(max-width:780px)]:max-w-full";

/** Both the loading and loaded Documents headers reserve the same rows. */
/** A phone's second header row, the same on every Home page: the search
 * field and the page's coral button on one line, a line under it. */
export const PHONE_HEAD = "phone:flex-col phone:items-stretch phone:gap-3 phone:px-3 phone:pt-3 phone:pb-[14px] phone:border-b phone:border-[var(--rule)]";
export const PHONE_HEAD_ACTIONS = "phone:ml-0 phone:gap-2";
/** A button in that row: painted 28px like the field beside it, with 8px
 * more to touch above and below. */
export const PHONE_CONTROL =
  "relative phone:h-7! phone:min-h-7! phone:px-2.5! phone:text-[11px]! phone:after:absolute phone:after:-inset-y-2 phone:after:inset-x-0";
/** A phone's list is one panel down to the foot of the screen with a line
 * between its rows, 10px in from each side and off the foot bar, 8px under
 * the head (Survey's "one panel per list"). */
export const PHONE_PANEL = "phone:mx-2.5 phone:mt-2 phone:mb-2.5";
export const DOCUMENT_HEAD = `${PAGE_HEAD} ${PHONE_HEAD}`;
export const DOCUMENT_TITLE_ROW = `${PAGE_HEAD_TITLE} shrink-0 phone:flex phone:items-center phone:gap-2`;
export const DOCUMENT_COUNT = `${PAGE_HEAD_COUNT} gap-2.5 phone:mt-0 phone:h-7 phone:flex-1`;
export const DOCUMENT_ACTIONS = `${PAGE_HEAD_ACTIONS} ${PHONE_HEAD_ACTIONS}`;
export const DOCUMENT_BUTTONS = "flex flex-none items-center gap-1.5 phone:gap-2 phone:min-w-0 phone:has-[[role=toolbar]]:flex-1 [@media(max-width:780px)]:flex-initial [@media(max-width:780px)]:flex-wrap [@media(max-width:780px)]:justify-end";
// Keep the 28px painted height even for a coarse pointer. An extra 8px on
// each side gives the full 44px hit area without shifting the header.
const DOC_CONTROL = "relative h-7! min-h-7! text-[11px]! after:absolute after:-inset-y-2 after:inset-x-0";
/** A ghost button on the ground: the ground's own hover and press, which show there. */
export const GROUND_BUTTON = `${BUTTON} enabled:hover:bg-[var(--hover-ground)] enabled:active:bg-[var(--pressed-ground)]`;
export const DOCUMENT_EXPORT = `${GROUND_BUTTON} ${DOC_CONTROL} px-2!`;
export const DOCUMENT_NEW = `${BUTTON_PRIMARY} ${DOC_CONTROL} px-2! phone:px-2.5!`;

/**
 * Home's Documents list, Survey's columns (globals.css .home-ledger-grid):
 * select, picture, File, Project, Last edited, Size and the ⋯ button. With
 * the Preview open the columns take Survey's fixed widths and the list's
 * own width decides whether Size and Project show.
 */
export function ledgerGridClass(preview: boolean): string {
  return preview ? "home-ledger-grid is-preview" : "home-ledger-grid";
}
/** The list's column heads: Survey's 11px labels, no tracking. */
export const LEDGER_HEAD =
  "sticky top-0 z-[3] border-b border-l-2 border-b-[var(--rule)] border-l-transparent bg-[var(--paper)] py-2 text-[11px] font-semibold leading-[1.4] tracking-normal text-[var(--ink-muted)]";
/** A column head that sorts: a 24px plate behind its 11px word shows the
 * shared hover and press (globals.css) without making the head taller. */
export const SORT_HEAD = "-my-1 flex h-6 cursor-pointer select-none items-center whitespace-nowrap rounded-[4px]";
/** One row: a line under it, the 2px edge Survey's previewed row wears. */
export const LEDGER_ROW = "border-b border-l-2 border-b-[var(--rule)] border-l-transparent";
// On phones the menu takes the checkbox slot and the picture moves to the
// end. Reserve that column even while the thumbnail is loading.
export const DOCUMENT_ROW = `${LEDGER_ROW} phone:grid-cols-[22px_minmax(0,1fr)_52px]! phone:gap-2 phone:py-2 phone:pl-1 phone:pr-2.5 phone:border-l-0`;
/** A Documents row's wrapper, which holds the row's grid (round 4): the
 * same phone columns as the row, so its subgrid row lines up on a phone. */
// A phone row is a line in Survey's one panel (hub.css .documents-mobile-list):
// at least 64px, a line under it, ⋮ | name and details | 52px picture.
export const DOCUMENT_ROW_GRID = "items-center border-l-2 border-l-transparent phone:min-h-16 phone:border-l-0 phone:border-b phone:border-b-[var(--rule)] phone:grid-cols-[22px_minmax(0,1fr)_52px]! phone:gap-2";
/** The row's own button inside that wrapper: the line under it; the
 * wrapper keeps the 2px edge, so the tracks line up with the heads'. */
export const DOCUMENT_ROW_BUTTON = "border-b border-b-[var(--rule)] phone:border-b-0 phone:min-h-16 phone:grid-cols-[22px_minmax(0,1fr)_52px]! phone:gap-2 phone:py-1 phone:pl-1 phone:pr-2.5";
export const DOCUMENT_PICTURE = "flex items-center justify-center phone:order-last phone:h-[54px] phone:overflow-hidden";
export const DOCUMENT_FILE = "flex min-w-0 flex-col justify-center px-[14px] py-3 phone:p-0";

/**
 * The list card beside Projects and Templates (Survey's .hub-panel-head and
 * .hub-side-list, KAL-907). The card keeps its 8px padding; the head row
 * adds 4px above, 6px at the sides and 8px below one 28px line (the coral
 * New button on the left), so the list's top line sits 49px under the
 * card's edge. The list then steps out over the card's padding, so that line
 * and the one under every row run the card's full width.
 */
export const LIST_CARD_HEAD = "flex min-h-9 shrink-0 items-center px-1.5 pb-2 pt-1";
export const LIST_CARD_LIST = "-mx-2 border-t border-[var(--rule)]";
/**
 * One row in that list: Survey's 50px row and the 1px line under it, the
 * 2px edge and 16px padding at the sides, square ends, so the picked row's
 * fill runs edge to edge. Survey's 13px/600 name sits on top (line height
 * 1.2, cut with "…"), its 11px meta line under it.
 */
export const LIST_CARD_ROW =
  "flex h-[51px] phone:h-[65px] w-full min-w-0 flex-col justify-center border-b border-l-2 border-b-[var(--rule)] border-l-transparent px-4 text-left";
export const LIST_CARD_NAME = "block min-w-0 truncate text-[13px] font-semibold leading-[1.2] phone:font-bold phone:leading-4 text-[var(--ink)]";

/**
 * The open project's head (Survey's .projects-open-head): 14px above and
 * below, 18px at the sides, a 1px line under it, the 22px/700 name and the
 * 28px buttons 14px apart, beside it or under it. The name's box is
 * Survey's rename field's height (36.8px), so a name alone keeps that height.
 */
export const DETAIL_HEAD =
  "flex min-h-16 shrink-0 flex-wrap items-center gap-x-3.5 gap-y-3.5 border-b border-[var(--rule)] px-[18px] py-3.5 phone:px-2.5 phone:py-3";
export const DETAIL_TITLE =
  "min-h-[36.8px] min-w-0 truncate text-[22px] font-bold leading-[34.8px] tracking-[-0.015em] text-[var(--ink)] phone:min-h-0 phone:text-[16px] phone:leading-[24px] phone:tracking-normal";
/** Survey's 24px square icon button (.hub-icon-btn) with its 14px glyph. */
export const ICON_BUTTON =
  "inline-grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-[6px] text-[var(--ink-muted)] hover:text-[var(--ink)] [&_svg]:h-[14px] [&_svg]:w-[14px] pointer-coarse:h-11 pointer-coarse:w-11 phone:h-11 phone:w-11";
