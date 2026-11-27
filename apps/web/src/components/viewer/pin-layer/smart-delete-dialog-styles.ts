// The node delete confirm wears Survey's DialogCard look, the same one every
// Walkthru dialog uses (KAL-851): scrim under an 8px blur, a 10px card with a
// line border, a 16px bold title, and a footer on the well grey.
import {
  DIALOG_CLOSE,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_NATIVE,
  DIALOG_TITLE,
  buttonClass,
} from "../../dialog-look";

export const CONFIRM_DIALOG_CLASS = `w-[360px] ${DIALOG_NATIVE}`;

export const CONFIRM_HEAD_CLASS = DIALOG_HEAD;

export const CONFIRM_TITLE_CLASS = DIALOG_TITLE;

export const CONFIRM_CLOSE_BTN_CLASS = DIALOG_CLOSE;

export const CONFIRM_BODY_CLASS =
  "px-[18px] pb-4 text-[12px] leading-[1.5] text-[var(--ink-soft)]";

export const CONFIRM_FOOTER_CLASS = DIALOG_FOOT;

export const CONFIRM_DELETE_BTN_CLASS = buttonClass("danger");

export const CONFIRM_KEEP_BTN_CLASS = buttonClass("ghost");
