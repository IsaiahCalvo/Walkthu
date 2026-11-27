// Survey's side rails (KAL-809): a 48px strip of 20px icons that always
// shows, and a 320px panel that opens beside it under a 36px head with a
// 13px title and a 28px close button. The open tab's icon turns coral; no
// fill. Hover and press come from the shared state rule in globals.css.

export const SIDE_STRIP_WIDTH = 48;
export const SIDE_PANEL_WIDTH = 320;
export const SIDE_OPEN_WIDTH = SIDE_STRIP_WIDTH + SIDE_PANEL_WIDTH;

/** The icon list at the top of a strip: 8px gutter, 4px between buttons. */
export const SIDE_STRIP_TABS =
  "flex flex-col gap-1 p-2 max-sm:px-0.5 pointer-coarse:px-0.5";

export const SIDE_STRIP_BUTTON =
  "flex h-10 w-full cursor-pointer items-center justify-center rounded-[6px] p-0 max-sm:h-11 max-sm:min-w-[44px] pointer-coarse:h-11 pointer-coarse:min-w-[44px]";

export const SIDE_PANEL_HEAD =
  "flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--bg-chrome)] pl-3 pr-1.5 max-sm:h-12 pointer-coarse:h-12";

export const SIDE_PANEL_TITLE = "truncate text-[13px] font-semibold leading-4 text-[var(--ink)]";

export const SIDE_PANEL_CLOSE =
  "inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-soft)] max-sm:h-11 max-sm:w-11 pointer-coarse:h-11 pointer-coarse:w-11";

/** A short screen (a small phone, or one held sideways) scrolls the strip. */
export const SIDE_STRIP_SHORT_SCREEN =
  "[@media(max-height:640px)]:overflow-y-auto [@media(max-height:640px)]:overflow-x-hidden [@media(max-height:640px)]:[scrollbar-width:none] [@media(max-height:640px)]:[&::-webkit-scrollbar]:hidden";
