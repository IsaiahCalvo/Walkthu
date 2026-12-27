"use client";

import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { FileDropOverlayState } from "@/vendor/survey-viewer/src/hooks/useFileDropZone.js";
import { FileDropCard } from "./file-drop-veil";

// A target shorter than this (a project row) gets its card under the outline
// instead of inside it, as in Survey's FileDropOverlay.jsx.
const CARD_INSIDE_MIN_HEIGHT = 140;
const CARD_HEIGHT = 72;
const CARD_GAP = 10;

function cardPlace(rect: FileDropOverlayState["rect"]): CSSProperties {
  if (!rect) return { left: "50%", top: "50%", transform: "translate(-50%, -50%)" };
  if (rect.height >= CARD_INSIDE_MIN_HEIGHT) {
    return { left: rect.left + rect.width / 2, top: rect.top + rect.height / 2, transform: "translate(-50%, -50%)" };
  }
  const below = rect.top + rect.height + CARD_GAP;
  return {
    left: Math.max(12, rect.left),
    top: below + CARD_HEIGHT < window.innerHeight ? below : Math.max(12, rect.top - CARD_HEIGHT - CARD_GAP),
  };
}

/**
 * What shows while files from the computer are held over an open walk or a
 * project: a 2px accent outline and a light tint over the place they will
 * land, and one small card that says what a drop does. It never takes the
 * pointer, so the drag keeps reaching what is under it.
 */
export function FileDropOverlay({ overlay }: { overlay: FileDropOverlayState | null }) {
  if (!overlay || typeof document === "undefined") return null;
  const { rect, label, hint, accept } = overlay;
  return createPortal(
    <div aria-hidden="true" data-testid="file-drop-overlay" className="pointer-events-none fixed inset-0 z-[99000]">
      {rect && accept ? (
        <div className="home-file-drop fixed rounded-[10px] border-2 border-[var(--accent)]" style={rect} />
      ) : null}
      <div className="fixed max-w-[min(420px,calc(100vw-24px))]" style={cardPlace(rect)}>
        <FileDropCard label={label} hint={hint} />
      </div>
    </div>,
    document.body,
  );
}
