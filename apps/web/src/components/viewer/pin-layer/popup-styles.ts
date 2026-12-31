// Popup card + header + body button class fragments. Light-surface palette only.
// Asserted by pin-layer.test.ts.

// z-10 sits ABOVE the pin overlay (z-[5]) but BELOW every chrome surface:
// app header (static, paints first), viewer toolbar (z-20), zoom controls
// (z-20), right-rail cover (z-30), notes drawer (z-50), floor rail. User
// requirement: popup must never visually cover any of those peripherals.
//
// Phase 03.5-06: width is now stage-driven (see POPUP_CARD_STAGE_CLASS below).
// The card matches Survey's selection quick bar and marker tap card: panel
// fill, a 1px line, 8px corners, the floating shadow. The width never
// animates (SUITE-RULES Motion): it changes at once between stages, and the
// card opens from its old bounds on a clip-path glide while the new body
// fades in, both on --motion-panel (use-popup-glide.ts).
export const POPUP_CARD_CLASS =
  "z-10 bg-[var(--surface-card)] border border-[var(--divider-on-surface)] shadow-[var(--shadow-float)] text-[var(--text-on-surface)] overflow-hidden";

// Per-stage width and corners. The card stages share one width so typing
// never reflows it; only the empty pill is narrower and fully round. On touch
// the head's three buttons are 44px and its words are 16px, so the card is
// wider to leave the Tag room ("Lobby camera" read "Lobby camer").
export const POPUP_CARD_STAGE_CLASS: Record<
  "compact-mid" | "full",
  string
> = {
  // Both narrow to the room on the node's side on a small screen (#1097).
  "compact-mid": "w-[220px] pointer-coarse:w-[288px] max-w-[var(--popup-max-w,none)] rounded-[8px]",
  // Capped to the room on the card's side (use-popup-floating-position.ts).
  // On a short screen (a phone held sideways) the cap leaves no room for the
  // notes editor, so the card scrolls instead (#692). So it does under a finger
  // at any height: beside a node in the middle of a phone the cap left the note
  // field and Upload out of reach (KAL-1018).
  "full": "w-[220px] pointer-coarse:w-[288px] max-w-[var(--popup-max-w,none)] rounded-[8px] flex flex-col max-h-[var(--popup-max-h,none)] [@media(max-height:500px)]:overflow-y-auto [@media(max-height:500px)]:overscroll-contain pointer-coarse:overflow-y-auto pointer-coarse:overscroll-contain",
};

// One fill for the whole card, as Survey's: the header is not a darker well.
export const POPUP_HEAD_CLASS =
  "@container flex h-9 items-center pointer-coarse:min-h-11 gap-0.5 pl-1 pr-0.5 border-b-[1px] border-[var(--divider-on-surface)] select-none";

// 03.5-09 polish round 5: 15px → 13px to match the tighter card width.
export const POPUP_TITLE_INPUT_CLASS =
  "flex-1 min-w-0 phone:-my-2.5 phone:py-2.5 text-ellipsis bg-transparent border-none outline-none text-[13px] font-semibold leading-[1.2] text-[var(--text-on-surface)] placeholder:text-[var(--text-on-surface-muted)]";

// Survey's quick bar button: 32px, 5px corners. Hover and press come from
// the shared state tints in globals.css, so no own hover fill here. On a small
// phone the card narrows to the room beside the node: the buttons give up 8px
// each there, or a Tag as short as "Node 2" reads "No…" (KAL-1018).
export const POPUP_HEAD_BTN_CLASS =
  "flex h-8 w-8 shrink-0 items-center pointer-coarse:h-11 pointer-coarse:w-11 @max-[240px]:pointer-coarse:w-9 justify-center rounded-[5px] text-[var(--text-on-surface-muted)] hover:text-[var(--text-on-surface)] transition-colors";

export const POPUP_BTN_GHOST_CLASS =
  "flex w-full items-center gap-1.5 px-2 py-1 text-left text-[12px] text-[var(--text-on-surface)] hover:bg-[var(--surface-hover)] transition-colors";

// min-h-0: when the card is capped, the body (and its tab body) gives up the
// height, not the head and Category rows. On a short screen, and under a
// finger, it keeps its height and the card scrolls (#692, KAL-1018).
export const POPUP_BODY_CLASS =
  "flex min-h-0 flex-col [@media(max-height:500px)]:shrink-0 pointer-coarse:shrink-0";

// 03.5-09 polish round 6: tighter section + smaller eyebrow.
// gap-2 → gap-1, px-3 py-3 → px-2 py-1.5; eyebrow 12 → 10px, tighter tracking.
export const POPUP_SECTION_CLASS =
  "flex flex-col gap-1 px-2 py-1.5 border-b-[1px] border-[var(--divider-on-surface-quiet)]";

// The pair of buttons at the top of the Audio and Media tabs: outlined, as in
// the Node's side panel. As bare words they read as two headings.
export const POPUP_ADD_BTN_CLASS =
  "flex h-7 min-w-0 flex-1 items-center justify-center pointer-coarse:min-h-11 rounded-md border border-[var(--divider-on-surface)] px-1 text-[12px] whitespace-nowrap";

// What an empty Audio or Media tab says.
export const POPUP_EMPTY_LINE_CLASS =
  "m-0 text-center text-[12px] text-[var(--text-on-surface-muted)]";

export const POPUP_SECTION_EYEBROW_CLASS =
  "text-[12px] font-semibold text-[var(--text-on-surface-muted)]";

export const POPUP_TAIL_FILL = "var(--surface-card)";
export const POPUP_TAIL_STROKE = "var(--divider-on-surface)";

// 03.5-09 polish round 6: 12 → 10px, px-3 → px-2.
export const POPUP_DRAFT_INDICATOR_CLASS =
  "text-[10px] text-[var(--text-on-surface-muted)] px-2 pb-1";

export const HOVER_TOOLTIP_CLASS =
  "z-[35] rounded-md bg-[var(--bg-elev-1)] border border-[var(--border-2)] px-2.5 py-1 text-[12px] leading-[1.4] text-[var(--text-secondary)] pointer-events-none whitespace-nowrap shadow-[0_4px_12px_rgba(0,0,0,0.5)]";
