// One look for every Walkthru dialog, measured from Survey's (KAL-789): a
// panel card with a line border, 10px corners and the floating shadow; an
// 18px gutter; a 15px bold title with a 24px close button; a footer row
// under a line holding the buttons.
export { buttonClass } from "./upload/home/home-control-classes";

export const DIALOG_SCRIM =
  "fixed inset-0 flex items-center justify-center bg-[var(--scrim)] px-4 [animation:wt-scrim-in_var(--motion-dialog)_var(--ease-out)]";

const CARD_LOOK =
  "overflow-hidden rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] text-[var(--ink)] shadow-[var(--shadow-float)] [animation:wt-dialog-in_var(--motion-dialog)_var(--ease-out)]";

/** Full width up to the max-w the caller adds (Tailwind has no class merge). */
export const DIALOG_CARD = `w-full ${CARD_LOOK}`;

/**
 * For a native <dialog>: centres it and paints the scrim behind it. The
 * caller adds its own width, such as w-[560px].
 */
export const DIALOG_NATIVE = `fixed left-1/2 top-1/2 m-0 max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 p-0 backdrop:bg-[var(--scrim)] backdrop:[animation:wt-scrim-in_var(--motion-dialog)_var(--ease-out)] ${CARD_LOOK}`;

export const DIALOG_HEAD =
  "flex items-start justify-between gap-3 px-[18px] pb-3 pt-[18px]";

export const DIALOG_TITLE = "text-[15px] font-bold leading-[1.3] text-[var(--ink)]";

export const DIALOG_SUB = "mt-0.5 text-[12px] leading-[1.4] text-[var(--ink-muted)]";

export const DIALOG_BODY = "px-[18px] pb-[18px]";

export const DIALOG_FOOT =
  "flex items-center justify-end gap-[5px] border-t border-[var(--rule)] px-[18px] py-3";

export const DIALOG_LABEL = "text-[12px] leading-[1.5] text-[var(--ink-soft)]";

/** A section head inside a dialog, such as "Active links". */
export const DIALOG_SECTION = "text-[13px] font-semibold text-[var(--ink)]";

export const DIALOG_INPUT =
  "h-8 w-full min-w-0 rounded-[6px] border border-[var(--edge)] bg-[var(--paper-deep)] px-2.5 text-[13px] text-[var(--ink)] outline-none placeholder:text-[var(--ink-quiet)] focus:border-[var(--accent)]";

/** A grey pick list, as Survey draws its dropdowns. */
export const DIALOG_SELECT =
  "h-[30px] cursor-pointer rounded-[6px] border-0 bg-[var(--bg-elev-3)] px-2.5 text-[12px] font-medium text-[var(--ink-soft)] outline-none";

export const DIALOG_CLOSE =
  "inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:text-[var(--ink)]";
