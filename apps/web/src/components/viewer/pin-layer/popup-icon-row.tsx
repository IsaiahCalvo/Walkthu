"use client";
// Phase 03.5-06 (D-01, D-03): action icon row for the compact-mid popup stage.
// Order matches mockup-B stage 2 (minus delete — removed in 03.5-09 polish):
// Notes / Audio / Media. Icons match the left ViewerToolbar style (1.5px
// stroke, currentColor, round line caps + line joins).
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
};

const STROKE = {
  fill: "none" as const,
  stroke: "currentColor",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  strokeWidth: 1.5,
};

export function NotesIcon() {
  // Mirrors viewer-toolbar.tsx `notes-option-1` (document with header + lines).
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
      <path d="M16 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" {...STROKE} />
      <path d="M16 3v5a2 2 0 0 0 2 2h2M8 13h7M8 17h4" {...STROKE} />
    </svg>
  );
}

export function AudioIcon() {
  // Custom microphone matching the left toolbar's stroke style — pill body
  // (mic capsule), arc stand, and base bar. No counterpart in viewer-toolbar
  // so this one is hand-rolled to the same 1.5px / round-cap aesthetic.
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
      <rect x="9" y="3" width="6" height="11" rx="3" {...STROKE} />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" {...STROKE} />
    </svg>
  );
}

export function MediaIcon() {
  // Mirrors viewer-toolbar.tsx `photo-option-1` (camera body + circle lens).
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
      <path d="m14.5 4 1.6 2H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3.9l1.6-2Z" {...STROKE} />
      <circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" strokeWidth={1.8} />
    </svg>
  );
}

export function PopupIconRow({
  onNotes,
  onAudio,
  onMedia,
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
        <NotesIcon />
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
        <AudioIcon />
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
        <MediaIcon />
      </button>
    </div>
  );
}
