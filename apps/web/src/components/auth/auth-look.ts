// The sign-in card, measured from Survey's sign-in dialog (KAL-789): one
// 440px panel card with a 28px gutter, a 17px bold title, 38px fields on
// ground with the edge border, a 40px coral button, grey provider buttons
// and underlined text links under a line.

export const AUTH_PAGE =
  "viewer-editorial h-full overflow-y-auto bg-[var(--bg-canvas-deep)] text-[var(--ink)]";

export const AUTH_COLUMN =
  "mx-auto flex min-h-full w-full max-w-[472px] flex-col justify-center px-4 py-8";

export const AUTH_CARD =
  "rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] p-7 shadow-[var(--shadow-float)] max-sm:p-5";

export const AUTH_TITLE = "text-[17px] font-bold leading-[1.2] text-[var(--ink)]";

export const AUTH_SUB = "mt-1.5 text-[12.5px] leading-[1.5] text-[var(--ink-muted)]";

export const AUTH_LABEL =
  "mt-3.5 block text-[12px] font-semibold leading-[1.25] text-[var(--ink-muted)] first-of-type:mt-6";

export const AUTH_INPUT =
  "mt-1.5 h-[38px] w-full rounded-[6px] border border-[var(--edge)] bg-[var(--paper-deep)] px-3 text-base sm:text-[13px] text-[var(--ink)] outline-none transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] placeholder:text-[var(--ink-quiet)] focus:border-[var(--ink-muted)]";

export const AUTH_PRIMARY =
  "mt-5 flex h-10 w-full cursor-pointer items-center justify-center rounded-[6px] border border-[var(--accent)] bg-[var(--accent)] px-4 text-[13px] font-bold text-[var(--on-accent)]";

/** A grey provider button, such as Continue with Google. */
export const AUTH_PROVIDER =
  "mt-2 flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-[6px] bg-[var(--bg-elev-3)] px-4 text-[13px] font-semibold text-[var(--ink)] [&_svg]:h-4 [&_svg]:w-4";

const AUTH_LINK_STATES =
  "cursor-pointer text-[var(--ink-soft)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--ink)] active:text-[var(--ink-muted)] active:duration-0";

/** A text link: one step lighter on hover, one step quieter on a press, on the state time (#945). */
export const AUTH_LINK = `${AUTH_LINK_STATES} py-1 font-semibold underline underline-offset-2`;

/** A link inside a sentence, such as "Terms of Service": Survey keeps the sentence's own weight. */
export const AUTH_TEXT_LINK = `${AUTH_LINK_STATES} underline underline-offset-2`;

/** "Forgot password?": quiet like the label beside it, no line until hover. */
export const AUTH_QUIET_LINK = `${AUTH_LINK_STATES} hover:underline underline-offset-2`;

export const AUTH_FOOT =
  "mt-5 flex flex-col items-center gap-2 border-t border-[var(--rule)] pt-5 text-center text-[12.5px] text-[var(--ink-muted)]";

export const AUTH_ERROR =
  "mt-4 rounded-[6px] border border-[var(--destructive)] bg-[var(--destructive-bg)] px-3 py-2 text-[12.5px] leading-[1.5] text-[var(--ink)]";

/**
 * A note that is not an error, such as "check your email" after sign-up
 * (#928). Red is for errors only (SUITE-RULES colours), so this sits on the
 * raised grey with a plain line, as Survey's auth message does.
 */
export const AUTH_NOTE =
  "mt-4 rounded-[6px] border border-[var(--rule)] bg-[var(--bg-elev-2)] px-3 py-2 text-[12.5px] leading-[1.5] text-[var(--ink)]";

/** "Continue without an account": the quietest thing on the card. */
export const AUTH_NO_ACCOUNT =
  "cursor-pointer p-2 text-[12px] text-[var(--ink-muted)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--ink-soft)]";
