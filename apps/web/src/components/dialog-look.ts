// One look for every Walkthru dialog, Survey's DialogCard (KAL-789, KAL-851):
// a plain dark scrim with no blur (SUITE-RULES, Dialogs); a panel card with a
// line border, 10px corners and the dialog shadow; a head padded 18px 18px 14px with a 16px bold title
// and its message 8px under it; a body padded 0 18px 16px; a footer on the
// well grey under a line, padded 12px 16px, with 8px between its buttons.
export { buttonClass } from "./upload/home/home-control-classes";

export const DIALOG_SCRIM =
  "dialog-scrim fixed inset-0 flex items-center justify-center bg-[var(--scrim)] px-4 [animation:wt-scrim-in_var(--motion-dialog)_var(--ease-out)]";

const CARD_LOOK =
  "overflow-hidden rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] text-[var(--ink)] shadow-[var(--shadow-dialog)] [animation:wt-dialog-in_var(--motion-dialog)_var(--ease-out)]";

/** Full width up to the max-w the caller adds (Tailwind has no class merge). */
export const DIALOG_CARD = `w-full ${CARD_LOOK}`;

/**
 * For a native <dialog>: centres it and paints the scrim behind it. The
 * caller adds its own width, such as w-[560px].
 */
export const DIALOG_NATIVE = `dialog-native fixed left-1/2 top-1/2 m-0 max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 p-0 backdrop:bg-[var(--scrim)] backdrop:[animation:wt-scrim-in_var(--motion-dialog)_var(--ease-out)] ${CARD_LOOK}`;

export const DIALOG_HEAD =
  "flex items-start justify-between gap-3 px-[18px] pb-[14px] pt-[18px]";

export const DIALOG_TITLE = "text-[16px] font-bold leading-[1.3] tracking-[-0.015em] text-[var(--ink)]";

export const DIALOG_SUB = "mt-2 text-[12px] leading-[1.5] text-[var(--ink-muted)]";

export const DIALOG_BODY = "px-[18px] pb-4";

export const DIALOG_FOOT =
  "flex flex-wrap items-center justify-end gap-2 border-t border-[var(--rule)] bg-[var(--paper-deep)] px-4 py-3";

export const DIALOG_LABEL = "text-[11px] leading-[1.5] text-[var(--ink-muted)]";

/** A section head inside a dialog, such as "Active links". */
export const DIALOG_SECTION = "text-[13px] font-semibold text-[var(--ink)]";

/** 16px on a phone, so iOS doesn't zoom the page when the field takes focus. */
export const DIALOG_INPUT =
  "h-8 w-full min-w-0 pointer-coarse:min-h-11 rounded-[6px] border border-[var(--edge)] bg-[var(--paper-deep)] px-2.5 text-[13px] phone:text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--ink-quiet)] focus:border-[var(--text-muted)]";

/** A grey pick list, Survey's suite pill: rests on hover grey, lifts on hover. */
export const DIALOG_SELECT =
  "h-[30px] pointer-coarse:min-h-11 cursor-pointer rounded-[6px] border-0 bg-[var(--bg-elev-2)] px-2.5 text-[12px] font-medium text-[var(--ink-soft)] outline-none hover:bg-[var(--bg-elev-3)] hover:text-[var(--ink)]";

/** Survey's close (.hub-icon-btn): a 13px glyph with no plate that grows to
 * 112% on hover and shrinks to 88% on a press over 100ms (globals.css
 * .home-icon-btn). */
export const DIALOG_CLOSE =
  "home-icon-btn inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:text-[var(--ink)]";

/** A dialog's dim while it leaves (globals.css [data-dialog-leaving]): the
 * card fades back to 0.98 over the fading dim; nothing in it takes a click
 * or focus. */
export function dialogLeavingProps(leaving: boolean) {
  return leaving ? ({ "data-dialog-leaving": "", inert: true, "aria-hidden": true } as const) : {};
}

/** --motion-dialog-exit: how long a leaving dialog stays. */
export const DIALOG_EXIT_MS = 120;
