// Survey's side rails (KAL-809): a 48px strip of 20px icons that always
// shows, and a 320px panel that opens beside it under a 36px head with a
// 13px title and a 28px close button. The open tab's icon turns coral; no
// fill. Like every chrome icon in Survey, hover paints no plate: the glyph
// grows to 108%, and a press tightens it to 92% (KAL-851).

export const SIDE_STRIP_WIDTH = 48;
export const SIDE_PANEL_WIDTH = 320;
export const SIDE_OPEN_WIDTH = SIDE_STRIP_WIDTH + SIDE_PANEL_WIDTH;

/** The icon list at the top of a strip: 8px gutter, 4px between buttons. */
export const SIDE_STRIP_TABS =
  "flex flex-col gap-1 p-2 max-sm:px-0.5 pointer-coarse:px-0.5";

/** Survey's chrome icon motion: no plate, the glyph grows on hover, tightens on press. */
export const GLYPH_MOTION =
  "hover:bg-transparent active:bg-transparent [&>*]:transition-[scale] [&>*]:duration-[var(--motion-state)] [&>*]:ease-[var(--ease-state)] hover:[&>*]:[scale:1.08] active:[&>*]:[scale:0.92] active:[&>*]:duration-0 disabled:[&>*]:[scale:none] motion-reduce:[&>*]:[scale:none]";

export const SIDE_STRIP_BUTTON =
  `${GLYPH_MOTION} flex h-10 w-full cursor-pointer items-center justify-center rounded-[6px] p-0 max-sm:h-11 max-sm:min-w-[44px] pointer-coarse:h-11 pointer-coarse:min-w-[44px]`;

export const SIDE_PANEL_HEAD =
  "flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--bg-chrome)] pl-3 pr-1.5 max-sm:h-12 pointer-coarse:h-12";

export const SIDE_PANEL_TITLE = "truncate text-[13px] font-semibold leading-4 text-[var(--ink)]";

export const SIDE_PANEL_CLOSE =
  `${GLYPH_MOTION} inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-soft)] max-sm:h-11 max-sm:w-11 pointer-coarse:h-11 pointer-coarse:w-11 hover:text-[var(--ink)]`;

/** A short screen (a small phone, or one held sideways) scrolls the strip. */
export const SIDE_STRIP_SHORT_SCREEN =
  "[@media(max-height:640px)]:overflow-y-auto [@media(max-height:640px)]:overflow-x-hidden [@media(max-height:640px)]:[scrollbar-width:none] [@media(max-height:640px)]:[&::-webkit-scrollbar]:hidden";
