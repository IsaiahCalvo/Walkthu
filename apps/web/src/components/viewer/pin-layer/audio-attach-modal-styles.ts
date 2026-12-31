// Audio attach modal styles — two cards (record, upload).
// It wears Survey's DialogCard look, the same one every Walkthru dialog uses
// (KAL-851, KAL-925): scrim under an 8px blur, a 10px card with a line
// border, a 16px bold title, the shared close (DialogCloseButton) and buttons.
import {
  DIALOG_HEAD,
  DIALOG_NATIVE,
  DIALOG_TITLE,
  buttonClass,
} from "../../dialog-look";

export const AUDIO_MODAL_CLASS = `w-[360px] ${DIALOG_NATIVE}`;

export const AUDIO_MODAL_HEAD_CLASS = DIALOG_HEAD;

export const AUDIO_MODAL_TITLE_CLASS = DIALOG_TITLE;

// The shared card clips its overflow, so the body scrolls itself on a short
// screen: End recording always stays reachable inside the card.
export const AUDIO_MODAL_BODY_CLASS =
  "flex max-h-[calc(100dvh-120px)] flex-col gap-3 overflow-y-auto px-[18px] pb-4";

export const RECORDING_ROW_CLASS = "flex h-[1.5em] min-w-0 items-center gap-2 text-[13px]";

const AUDIO_OPTION_CARD_SHAPE =
  "flex flex-col gap-2 rounded-[8px] p-4 border border-[var(--divider-on-surface)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)]";

export const AUDIO_OPTION_CARD_CLASS = `${AUDIO_OPTION_CARD_SHAPE} bg-[var(--surface-section)]`;

/** The chosen card (recording now) takes the app's one selected fill, as
 * Survey's chosen row does: grey, never a coral frame. */
export const AUDIO_OPTION_CARD_SELECTED_CLASS = `${AUDIO_OPTION_CARD_SHAPE} bg-[var(--bg-elev-3)]`;

export const AUDIO_OPTION_HEADER_CLASS =
  "text-[13px] font-semibold flex items-center gap-2";

export const AUDIO_OPTION_SUB_CLASS =
  "text-[13px] text-[var(--text-on-surface-muted)]";

export const AUDIO_OPTION_CTA_CLASS = `${buttonClass("primary")} self-start`;

export const AUDIO_OPTION_QUIET_CTA_CLASS = `${buttonClass("ghost")} self-start`;

// Recording-active indicator — destructive color per UI-SPEC §Color.
export const RECORDING_DOT_CLASS =
  "inline-block h-2.5 w-2.5 rounded-full bg-[var(--destructive)] animate-pulse";

export const RECORDING_DOT_PAUSED_CLASS =
  "inline-block h-2.5 w-2.5 rounded-full bg-[var(--text-muted)]";

export const RECORDING_PAUSE_CLASS = `${buttonClass("ghost")} flex-1`;

export const RECORDING_END_CLASS = `${buttonClass("danger")} flex-1 whitespace-nowrap`;

export const RECORDING_ELAPSED_CLASS = "text-[13px] font-semibold tabular-nums";
