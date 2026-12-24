// Survey's side rails (KAL-809): a 48px strip of 18px icons that always
// shows, and a 320px panel that opens beside it under a 36px head with a
// 13px title and a 28px close button. The open tab's icon turns coral; no
// fill.

export const SIDE_STRIP_WIDTH = 48;
export const SIDE_PANEL_WIDTH = 320;
export const SIDE_OPEN_WIDTH = SIDE_STRIP_WIDTH + SIDE_PANEL_WIDTH;

/** The icon list at the top of a strip: 8px gutter, 4px between buttons. */
export const SIDE_STRIP_TABS =
  "flex flex-col gap-1 p-2 phone:px-0.5 pointer-coarse:px-0.5";

/**
 * The states of every icon button round the drawing, as Survey's suite look
 * (states.css): a mouse hover fills it, a press fills it darker at once, and
 * the glyph holds still. Hover leaves a chosen one alone; a press shows on it.
 */
export const CHROME_BUTTON_STATES =
  "transition-[color,background-color] duration-[var(--motion-state)] ease-[var(--ease-state)] enabled:not-aria-pressed:not-aria-selected:not-data-[active=true]:hover:bg-[var(--bg-elev-2)] enabled:active:bg-[var(--pressed)]! active:transition-none";

export const SIDE_STRIP_BUTTON =
  `${CHROME_BUTTON_STATES} flex h-10 w-full text-[var(--text-2)] enabled:not-aria-pressed:hover:text-[var(--text-1)] aria-pressed:text-[var(--accent)] cursor-pointer disabled:cursor-not-allowed disabled:text-[var(--text-off)] items-center justify-center rounded-[6px] p-0 phone:h-11 phone:min-w-[44px] pointer-coarse:h-11 pointer-coarse:min-w-[44px]`;

export const SIDE_PANEL_HEAD =
  "flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--bg-chrome)] pl-3 pr-1.5 phone:h-12 pointer-coarse:h-12";

export const SIDE_PANEL_TITLE = "truncate text-[13px] font-semibold leading-4 text-[var(--ink)]";

// Survey's panel heads keep a bare glyph that grows on hover and tightens on press.
export const SIDE_PANEL_CLOSE =
  `hover:bg-transparent active:bg-transparent [&>*]:transition-[scale] [&>*]:duration-[var(--motion-state)] [&>*]:ease-[var(--ease-state)] hover:[&>*]:[scale:1.08] active:[&>*]:[scale:0.92] active:[&>*]:duration-0 motion-reduce:[&>*]:[scale:none] inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-soft)] phone:h-11 phone:w-11 pointer-coarse:h-11 pointer-coarse:w-11 hover:text-[var(--ink)]`;

/** A short screen (a small phone, or one held sideways) scrolls the strip. */
export const SIDE_STRIP_SHORT_SCREEN =
  "min-h-0 max-h-full [@media(max-height:640px)]:overflow-y-auto [@media(max-height:640px)]:overflow-x-hidden [@media(max-height:640px)]:overscroll-y-contain [@media(max-height:640px)]:touch-pan-y";

/**
 * The left strip on a desk: only its tabs scroll on a short screen, so its
 * foot stays in reach and the Toolbars card beside it is not cut. In a very
 * short window (a page zoomed to 400%) the whole strip scrolls.
 */
export const SIDE_STRIP_SHORT_TABS =
  "min-h-0 flex-1 [@media(max-height:640px)]:overflow-y-auto [@media(max-height:640px)]:overscroll-y-contain [@media(max-height:400px)]:flex-none [@media(max-height:400px)]:overflow-visible";
export const SIDE_STRIP_VERY_SHORT =
  "min-h-0 [@media(max-height:400px)]:overflow-y-auto [@media(max-height:400px)]:overflow-x-hidden";
