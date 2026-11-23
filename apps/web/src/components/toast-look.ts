// Survey's toast (KAL-809): one calm note at the bottom centre, on the panel
// grey inside a thin line, 8px corners, 13px medium words, rising 8px as it
// fades in. Only trouble carries a colour. An action is an underlined link.

/** Where a toast sits: fixed, bottom centre, above floating chrome. */
export const TOAST_SPOT =
  "pointer-events-none fixed bottom-6 left-1/2 z-[1000] flex -translate-x-1/2 flex-col items-center gap-2";

const TOAST_SHAPE =
  "pointer-events-auto flex max-w-[min(92vw,420px)] items-center gap-4 rounded-[8px] border px-3.5 py-[9px] text-[13px] font-medium leading-[1.45] text-[var(--ink)] shadow-[0_12px_30px_rgba(0,0,0,0.5)] [animation:wt-toast-in_var(--motion-state)_var(--ease-state)]";

export const TOAST = `${TOAST_SHAPE} border-[var(--rule)] bg-[var(--bg-elev-1)]`;

export const TOAST_ERROR = `${TOAST_SHAPE} border-[var(--destructive)] bg-[var(--destructive-bg)]`;

export const TOAST_ACTION =
  "shrink-0 cursor-pointer font-normal text-[var(--ink-soft)] underline underline-offset-2 hover:text-[var(--ink)]";
