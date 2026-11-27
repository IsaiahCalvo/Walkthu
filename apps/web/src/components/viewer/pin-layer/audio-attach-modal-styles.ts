// Audio attach modal styles — three-option card layout (record / upload / link-master).
// Pattern: share-modal.tsx + share-modal-styles.ts (Phase 2 sibling).

export const AUDIO_MODAL_CLASS =
  "fixed left-1/2 top-1/2 w-[360px] max-w-[90vw] -translate-x-1/2 -translate-y-1/2 rounded-[12px] bg-[var(--surface-card)] text-[var(--text-on-surface)] shadow-[0_10px_40px_rgba(0,0,0,0.4)] backdrop:bg-[rgba(15,17,21,0.85)] backdrop:backdrop-blur-md";

export const AUDIO_MODAL_HEAD_CLASS =
  "flex items-center justify-between gap-3 px-5 pt-5 pb-3 border-b-[1px] border-[var(--divider-on-surface)]";

export const AUDIO_MODAL_TITLE_CLASS = "text-[15px] font-semibold leading-[1.2]";

export const AUDIO_MODAL_CLOSE_BTN_CLASS =
  "flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)] transition-colors";

export const AUDIO_MODAL_BODY_CLASS = "flex flex-col gap-3 px-5 py-4";

export const AUDIO_OPTION_CARD_CLASS =
  "flex flex-col gap-2 rounded-[8px] bg-[var(--surface-section)] p-4 border border-[var(--divider-on-surface)] transition-colors";

export const AUDIO_OPTION_CARD_SELECTED_CLASS = "border-[var(--accent)]";

export const AUDIO_OPTION_CARD_DISABLED_CLASS = "opacity-50 cursor-not-allowed";

export const AUDIO_OPTION_HEADER_CLASS =
  "text-[13px] font-semibold flex items-center gap-2";

export const AUDIO_OPTION_SUB_CLASS =
  "text-[13px] text-[var(--text-on-surface-muted)]";

export const AUDIO_OPTION_CTA_CLASS =
  "rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[var(--on-accent)] transition-colors enabled:hover:bg-[var(--accent-hover)] disabled:opacity-50 disabled:cursor-not-allowed self-start";

// Recording-active indicator — destructive color per UI-SPEC §Color.
export const RECORDING_DOT_CLASS =
  "inline-block h-2.5 w-2.5 rounded-full bg-[var(--destructive)] animate-pulse";

export const RECORDING_ELAPSED_CLASS = "text-[13px] font-semibold tabular-nums";
