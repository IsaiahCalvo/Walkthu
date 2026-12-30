import { useEffect, useRef, useState } from "react";
import { FIELD_FOCUS } from "@/components/upload/home/home-control-classes";
import { isValidYoutubeUrl } from "@tiptap/extension-youtube";
import type { Editor } from "@tiptap/react";
import { Video } from "lucide";
import { MorphIcon } from "morphicons/react";
import { insertAfterSelection } from "./tiptap-insert-after";
import { AnchoredLayer, DismissBarrier } from "../markup-style-controls";
import {
  TIPTAP_TOOLBAR_BTN_ACTIVE_CLASS,
  TIPTAP_TOOLBAR_BTN_CLASS,
} from "./tiptap-editor-styles";

type TipTapVideoInsertButtonProps = {
  editor: Editor;
};

export function TipTapVideoInsertButton({ editor }: TipTapVideoInsertButtonProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");
  const [videoError, setVideoError] = useState<string | null>(null);
  const videoUrlInputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    // The card is hidden until it has its place, one commit later, and a
    // hidden field takes no focus. Focus alone would scroll what holds it.
    const frame = requestAnimationFrame(() => videoUrlInputRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [popoverOpen]);

  function handleInsert() {
    const url = videoUrl.trim();
    if (!isValidYoutubeUrl(url)) {
      setVideoError("Please paste a valid YouTube URL.");
      return;
    }

    const ok = insertAfterSelection(editor, { type: "youtube", attrs: { src: url } });
    if (!ok) {
      setVideoError("Could not insert video. Try a different URL.");
      return;
    }

    setPopoverOpen(false);
    setVideoUrl("");
    setVideoError(null);
  }

  function handleCancel() {
    setPopoverOpen(false);
    setVideoUrl("");
    setVideoError(null);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-tiptap-slot="video"
        aria-label="Insert video"
        title="Insert video (YouTube URL)"
        aria-expanded={popoverOpen}
        aria-haspopup="dialog"
        onClick={() => {
          setVideoError(null);
          setPopoverOpen((prev) => !prev);
        }}
        className={`${TIPTAP_TOOLBAR_BTN_CLASS} ${
          popoverOpen ? TIPTAP_TOOLBAR_BTN_ACTIVE_CLASS : ""
        }`}
      >
        <MorphIcon icon={Video} size={14} strokeWidth={1.8} reducedMotion="user" />
      </button>
      {popoverOpen && (
        <>
        <DismissBarrier active insideRefs={[cardRef, buttonRef]} onDismiss={handleCancel} />
        {/* Hung from the button on the window, not inside the panel: the panel
            cut the card off at its edge and slid sideways to show the field. */}
        <AnchoredLayer anchorRef={buttonRef} align="center">
        {() => (
        <div
          ref={cardRef}
          role="dialog"
          aria-label="Insert YouTube video"
          data-testid="tiptap-video-popover"
          className="flex w-64 flex-col gap-1 rounded border border-[var(--divider-on-surface-quiet)] bg-[var(--surface-section)] p-2 shadow-lg"
        >
          <input
            ref={videoUrlInputRef}
            type="url"
            placeholder="Paste YouTube URL"
            value={videoUrl}
            onChange={(event) => {
              setVideoUrl(event.target.value);
              if (videoError) setVideoError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                handleInsert();
              } else if (event.key === "Escape") {
                event.preventDefault();
                handleCancel();
              }
            }}
            className={`h-7 rounded border border-[var(--divider-on-surface-quiet)] bg-[var(--bg-elev-1)] px-2 text-[12px] text-[var(--text-on-surface)] outline-none ${FIELD_FOCUS}`}
          />
          {videoError && (
            <span role="alert" className="text-[11px] text-[var(--danger-text)]">
              {videoError}
            </span>
          )}
          <div className="flex justify-end gap-1">
            <button
              type="button"
              onClick={handleCancel}
              className="h-6 rounded px-2 text-[11px] text-[var(--text-on-surface-muted)] hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleInsert}
              className="h-6 rounded bg-[var(--accent)] px-2 text-[11px] font-semibold text-[var(--on-accent)] hover:opacity-90"
            >
              Insert
            </button>
          </div>
        </div>
        )}
        </AnchoredLayer>
        </>
      )}
    </>
  );
}
