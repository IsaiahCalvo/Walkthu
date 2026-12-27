// Survey's toast (KAL-809): one calm note at the bottom centre, on the panel
// grey inside a thin line, 8px corners, 13px medium words, rising 8px as it
// fades in. Only trouble carries a colour. An action is an underlined link.

/**
 * Where a toast sits: fixed, bottom centre, above floating chrome. It spans
 * the screen less 12px each side and centres the toast in it: pinned at
 * left 50%, a toast got only half a phone's width and wrapped a word a line.
 * On a phone (the screen rule, lib/phone-layout.ts) the stack hangs from the
 * top instead, just under the top bar (globals.css, [data-toast-stack]), as
 * Survey's does, so no bottom bar, sheet or keyboard can cover it. On a
 * desk it is lifted clear of bottom chrome (the pinned tools bar along the
 * bottom), as Survey's ToastHost does: --toast-bottom (toast-stack.tsx).
 */
export const TOAST_SPOT =
  "pointer-events-none fixed inset-x-3 bottom-[var(--toast-bottom,24px)] z-[100000] flex flex-col items-center gap-2";

const TOAST_SHAPE =
  "pointer-events-auto flex max-w-[min(92vw,420px)] items-center gap-4 rounded-[8px] border px-3.5 py-[9px] text-[13px] font-medium leading-[1.45] text-[var(--ink)] shadow-[var(--shadow-toast)] [animation:wt-toast-in_var(--motion-toast)_var(--ease-out)]";

export const TOAST = `${TOAST_SHAPE} border-[var(--rule)] bg-[var(--bg-elev-1)]`;

// Survey's --alert-danger-border: the red at 45%, not the solid red (KAL-851).
export const TOAST_ERROR = `${TOAST_SHAPE} border-[var(--danger-border)] bg-[var(--destructive-bg)]`;

// Survey's --alert-warning-*: the caution at 14% over the panel and 45% round
// it. It leads with an icon, never colour alone.
export const TOAST_WARN = `${TOAST_SHAPE} border-[color-mix(in_srgb,var(--warn)_45%,transparent)] bg-[color-mix(in_srgb,var(--warn)_14%,var(--bg-elev-1))]`;

export const TOAST_ACTION =
  "shrink-0 cursor-pointer font-normal text-[var(--ink-soft)] underline underline-offset-2 hover:text-[var(--ink)]";
