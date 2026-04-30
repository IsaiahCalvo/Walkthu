// Popup card + header + body button class fragments. Light-surface palette only.
// Asserted by pin-layer.test.ts.

// z-10 sits ABOVE the pin overlay (z-[5]) but BELOW every chrome surface:
// app header (static, paints first), viewer toolbar (z-20), zoom controls
// (z-20), right-rail cover (z-30), notes drawer (z-50), floor rail. User
// requirement: popup must never visually cover any of those peripherals.
//
// Phase 03.5-06: width is now stage-driven (see POPUP_CARD_STAGE_CLASS below).
// transition-[width] smooths the stage-1 → stage-2 200→280 jump so Floating
// UI's animationFrame autoUpdate re-anchors during the 150ms slide rather
// than snapping (Pitfall 7 mitigation). Border-radius stays inline-fragment
// so stage 1 (rounded-full pill) can override the default 12px corners.
export const POPUP_CARD_CLASS =
  "z-10 bg-[var(--surface-card)] shadow-[0_10px_40px_rgba(0,0,0,0.4)] text-[var(--text-on-surface)] overflow-hidden transition-[width] duration-150";

// Phase 03.5-06 (Pitfall 7): per-stage width + corner-radius. Stage 2 and 3
// share the 280px width to keep the typing-flow stable — only the empty
// initial pill is narrower (200px). Stage 1 uses rounded-full to match the
// mockup-B "compact pill" silhouette.
export const POPUP_CARD_STAGE_CLASS: Record<
  "compact-pill" | "compact-mid" | "full",
  string
> = {
  // 03.5-09 polish round 5: pill 180 → 160, mid/full 240 → 220.
  "compact-pill": "w-[160px] rounded-full",
  "compact-mid": "w-[220px] rounded-[12px]",
  "full": "w-[220px] rounded-[12px]",
};

// Phase 03.5-06: stage-1 inline minimal header. Bypasses <PopupHeader> so
// stage 1 can render as a single rounded-full pill with title input + a
// lone "+" button. Avoids expanding PopupHeader's API surface (PLAN-CHECK
// note 5: + button sets local notesEditing=true, NOT a reducer action).
export const POPUP_PILL_HEAD_CLASS =
  "flex items-center gap-2 px-3 py-2 select-none";

export const POPUP_PILL_PLUS_BTN_CLASS =
  "flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)] transition-colors";

// 03.5-09 polish round 5: even tighter — px-3 → px-2, py-1.5 → py-1,
// gap-2 → gap-1. Buttons (h-7) still anchor the row height; only padding
// shrinks.
export const POPUP_HEAD_CLASS =
  "flex items-center gap-1 px-2 py-1 bg-[var(--surface-section)] border-b-[1px] border-[var(--divider-on-surface)] select-none";

// 03.5-09 polish round 5: 15px → 13px to match the tighter card width.
export const POPUP_TITLE_INPUT_CLASS =
  "flex-1 min-w-0 bg-transparent border-none outline-none text-[13px] font-semibold leading-[1.2] text-[var(--text-on-surface)] placeholder:text-[var(--text-on-surface-muted)]";

// 03.5-09 polish round 4: head btn h-6 → h-7 to give the inline SVG icons
// more rendering pixels (h-4 → h-5 inside) without bumping stroke weight
// (which would make the expand chevron tip collide with the vertical
// divider line — only ~2 units of clearance at viewBox-scale).
export const POPUP_HEAD_BTN_CLASS =
  "flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)] transition-colors";

// 03.5-09 polish round 6: gap-2 → gap-1.5, px-3 py-2 → px-2 py-1, 13 → 12px.
export const POPUP_BTN_GHOST_CLASS =
  "flex w-full items-center gap-1.5 px-2 py-1 text-left text-[12px] text-[var(--text-on-surface)] hover:bg-[var(--surface-hover)] transition-colors";

export const POPUP_BODY_CLASS =
  "flex flex-col";

// 03.5-09 polish round 6: tighter section + smaller eyebrow.
// gap-2 → gap-1, px-3 py-3 → px-2 py-1.5; eyebrow 12 → 10px, tighter tracking.
export const POPUP_SECTION_CLASS =
  "flex flex-col gap-1 px-2 py-1.5 border-b-[1px] border-[var(--divider-on-surface-quiet)]";

export const POPUP_SECTION_EYEBROW_CLASS =
  "text-[10px] font-semibold uppercase tracking-[0.3px] text-[var(--text-on-surface-muted)]";

export const POPUP_TAIL_FILL = "var(--surface-card)";
export const POPUP_TAIL_STROKE = "var(--divider-on-surface)";

// 03.5-09 polish round 6: 12 → 10px, px-3 → px-2.
export const POPUP_DRAFT_INDICATOR_CLASS =
  "text-[10px] text-[var(--text-on-surface-muted)] px-2 pb-1";

export const HOVER_TOOLTIP_CLASS =
  "z-[35] rounded-md bg-[var(--bg-elev-1)] border border-[var(--border-2)] px-2.5 py-1 text-[12px] leading-[1.4] text-[var(--text-secondary)] pointer-events-none whitespace-nowrap shadow-[0_4px_12px_rgba(0,0,0,0.5)]";
