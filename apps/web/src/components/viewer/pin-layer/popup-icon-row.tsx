"use client";
// Phase 03.5-06 (D-01, D-03): 4-icon action row for the compact-mid popup
// stage. Order matches mockup-B stage 2: Notes / Audio / Media / Delete.
// Emoji icons for v1 (matches mockup); a follow-up polish task can swap to
// lucide-react SVGs if/when we add the dependency.
//
// Each button logs a scoped diagnostic seam ([popup:icon-*]) per
// feedback_debug_when_asking_test.md so the Ctrl+Shift+L dump can root-cause
// "icon click did nothing" reports during 03.5 manual smoke. Stripped at
// 03.5-close by Plan 10.

import { ICON_ROW_CLASS, ICON_BTN_CLASS } from "./popup-icon-row-styles";

export type PopupIconRowProps = {
  onNotes: () => void;
  onAudio: () => void;
  onMedia: () => void;
  onDelete: () => void;
};

export function PopupIconRow({
  onNotes,
  onAudio,
  onMedia,
  onDelete,
}: PopupIconRowProps) {
  return (
    <div
      className={ICON_ROW_CLASS}
      role="toolbar"
      aria-label="Pin actions"
      data-testid="popup-icon-row"
    >
      <button
        type="button"
        aria-label="Add notes"
        title="Add notes"
        className={ICON_BTN_CLASS}
        onClick={() => {
          if (typeof window !== "undefined") console.log("[popup:icon-notes]");
          onNotes();
        }}
      >
        {"📝"}
      </button>
      <button
        type="button"
        aria-label="Add audio"
        title="Add audio"
        className={ICON_BTN_CLASS}
        onClick={() => {
          if (typeof window !== "undefined") console.log("[popup:icon-audio]");
          onAudio();
        }}
      >
        {"🎙"}
      </button>
      <button
        type="button"
        aria-label="Add media"
        title="Add media"
        className={ICON_BTN_CLASS}
        onClick={() => {
          if (typeof window !== "undefined") console.log("[popup:icon-media]");
          onMedia();
        }}
      >
        {"🖼"}
      </button>
      <button
        type="button"
        aria-label="Delete pin"
        title="Delete pin"
        className={ICON_BTN_CLASS}
        onClick={() => {
          if (typeof window !== "undefined") console.log("[popup:icon-delete]");
          onDelete();
        }}
      >
        {"🗑"}
      </button>
    </div>
  );
}
