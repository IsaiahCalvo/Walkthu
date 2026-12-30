"use client";

import { PinKindGlyph } from "@/vendor/survey-viewer/src/components/pins/PinGlyphs";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { putPageCommentDown, requestPageComment, setPageCommentHint, usePagePins } from "./page-pins-store";

/**
 * Puts the next press on the page down as a comment, and says so. False where
 * the page can't take one (no viewer in front, or a database that does not
 * keep a comment's spot yet).
 */
export function placePageComment(walkthroughId: string): boolean {
  if (!requestPageComment(walkthroughId)) return false;
  const touch = window.matchMedia?.("(pointer: coarse), (hover: none)").matches;
  setPageCommentHint(
    showToast(`${touch ? "Tap" : "Click"} the page where the comment goes.`, "info", { passThrough: true }),
  );
  return true;
}

/** Page comment in the Insert row, before Image, as Survey's. Not where a page can't take one. */
export function PageCommentToolButton({ walkthroughId, className, onOpen }: {
  walkthroughId: string;
  className: string;
  /** Puts the row's other tools down first. */
  onOpen: () => void;
}) {
  const ready = usePagePins((state) => state.readyFor === walkthroughId);
  const armed = usePagePins((state) => state.armedFor === walkthroughId);
  if (!ready) return null;
  return (
    <button
      type="button"
      aria-label="Page comment"
      data-tip="Page comment"
      aria-pressed={armed}
      className={className}
      onClick={() => {
        onOpen();
        if (armed) putPageCommentDown();
        else placePageComment(walkthroughId);
      }}
    >
      <PinKindGlyph kind="comment" size={18} />
    </button>
  );
}
