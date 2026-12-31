"use client";
import { useBackLayer } from "@/lib/back-layer";
import { useTabKeptIn } from "@/lib/dialog-focus";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MediaRecord } from "@/lib/walkthroughs";
import { Pause, Play } from "lucide";
import { MorphIcon } from "morphicons/react";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { useNativeDialogPresence } from "@/components/use-dialog-exit";
import { seekByKey } from "../media-seek";
import { isClickOutsideDialog } from "../share-modal-behavior";
import { buttonClass } from "@/components/upload/home/home-control-classes";
import {
  CHECKERBOARD_STYLE,
  LIGHTBOX_BODY_CLASS,
  LIGHTBOX_DIALOG_CLASS,
  LIGHTBOX_HEAD_CLASS,
  LIGHTBOX_IMAGE_CLASS,
  LIGHTBOX_NEXT_CLASS,
  LIGHTBOX_PREV_CLASS,
  LIGHTBOX_SCRUBBER_CLASS,
  LIGHTBOX_STAGE_CLASS,
  LIGHTBOX_STAGE_GUTTERS_CLASS,
  LIGHTBOX_TITLE_CLASS,
  LIGHTBOX_TRACK_CLASS,
  LIGHTBOX_TRACK_FILL_CLASS,
  LIGHTBOX_VIDEO_BUTTON_CLASS,
  LIGHTBOX_VIDEO_CLASS,
  LIGHTBOX_VIDEO_ROW_CLASS,
} from "./media-lightbox-styles";
import { dropSteadyMediaLink, steadyMediaLink } from "./steady-media-link";
import { loadFailedWords } from "@/lib/unplanned-failure-words";

const PLAYBACK_RATES = [1, 1.5, 2] as const;
type PlaybackRate = (typeof PLAYBACK_RATES)[number];

export type MediaLightboxProps = {
  open: boolean;
  items: MediaRecord[];
  initialIndex: number;
  onClose: () => void;
};

/**
 * Click-to-expand viewer for the photo + video gallery (03.5-09g), in
 * Survey's photo viewer look (KAL-925, media-lightbox-styles.ts).
 *
 * A native <dialog> on the shared dialog card: "Photo 2 of 9" as the title,
 * the shared close, the item on a stage with prev / next on its sides, and
 * for a video a play / pause button, a scrub bar and a 1x / 1.5x / 2x speed
 * toggle under it. Closes on Escape, the close button, or a click on the
 * scrim, and fades out on the dialog exit time (useNativeDialogPresence).
 * The arrow keys flip.
 *
 * Keeps its index local: flipping here does NOT touch the carousel index in
 * the popup / sidebar.
 */
export function MediaLightbox({ open, items, initialIndex, onClose }: MediaLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const prevRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const rafRef = useRef<number | null>(null);
  const [index, setIndex] = useState(initialIndex);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [rate, setRate] = useState<PlaybackRate>(1);

  const last = Math.max(0, items.length - 1);
  const safeIndex = Math.min(Math.max(0, index), last);
  const item = items[safeIndex];
  const [failed, setFailed] = useState(false);
  const attempt = useRef(0);
  // One link for as long as it works: a new one rewound and stopped a playing
  // video every few minutes (#813). When it fails, the newest takes over and
  // the video goes on from where it was.
  const [, showNewerLink] = useState(0);
  const link = item ? steadyMediaLink(item) : null;
  const goOnFrom = useRef<{ time: number; playing: boolean } | null>(null);
  const onLinkFailed = () => {
    const v = videoRef.current;
    if (dropSteadyMediaLink(item)) {
      goOnFrom.current = v ? { time: v.currentTime, playing } : null;
      showNewerLink((n) => n + 1);
      return;
    }
    setPlaying(false);
    setFailed(true);
  };

  // A picture that failed is asked for again only under a new key: by Try
  // again, on the next opening, and when the connection is back.
  const [tries, setTries] = useState(0);
  const tryAgain = useCallback(() => {
    setFailed(false);
    setTries((n) => n + 1);
  }, []);
  const lostPhoto = failed && item?.kind === "photo";
  useEffect(() => {
    if (!lostPhoto) return;
    window.addEventListener("online", tryAgain);
    return () => window.removeEventListener("online", tryAgain);
  }, [lostPhoto, tryAgain]);

  // Each opening starts at the item that was clicked. While it closes it
  // keeps showing the last item, so the fade-out never swaps the picture.
  const openedAt = open ? initialIndex : null;
  const [shownOpenedAt, setShownOpenedAt] = useState(openedAt);
  if (openedAt !== shownOpenedAt) {
    setShownOpenedAt(openedAt);
    if (openedAt !== null) {
      setIndex(openedAt);
      setRate(1);
      if (lostPhoto) tryAgain();
    }
  }

  // showModal, and a close that fades out first (SUITE-RULES Motion).
  useNativeDialogPresence(dialogRef, open);
  const keepTab = useTabKeptIn(dialogRef);

  // Rewind the video when navigating to another item or opening again.
  // Closing only pauses it: it stays on its frame while the card fades out.
  useEffect(() => {
    const v = videoRef.current;
    attempt.current++;
    v?.pause();
    const from = goOnFrom.current;
    goOnFrom.current = null;
    if (open) {
      if (v) v.currentTime = from?.time ?? 0;
      setPlaying(false);
      if (!from) setProgress(0);
      setFailed(false);
      if (v && from?.playing) void v.play()?.catch(() => {});
    }
    return () => {
      attempt.current++;
      v?.pause();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [item?.id, link, open]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate, item?.id, link]);

  const close = useCallback(() => {
    if (videoRef.current) videoRef.current.pause();
    setPlaying(false);
    onClose();
  }, [onClose]);
  // The viewer fills the screen: Back closes it before it leaves the walk
  // (lib/back-layer.ts), as Survey's do.
  useBackLayer(open, close);

  // Survey hides an arrow at either end. When the one in use goes, focus
  // steps to the other so it never falls out of the dialog.
  const refocusNav = useRef<"prev" | "next" | null>(null);
  const goPrev = useCallback(() => {
    if (safeIndex <= 0) return;
    if (document.activeElement === prevRef.current) refocusNav.current = "prev";
    setIndex(safeIndex - 1);
  }, [safeIndex]);
  const goNext = useCallback(() => {
    if (safeIndex >= last) return;
    if (document.activeElement === nextRef.current) refocusNav.current = "next";
    setIndex(safeIndex + 1);
  }, [safeIndex, last]);
  useLayoutEffect(() => {
    const want = refocusNav.current;
    if (!want) return;
    refocusNav.current = null;
    const same = want === "prev" ? prevRef.current : nextRef.current;
    const other = want === "prev" ? nextRef.current : prevRef.current;
    const target = same ?? other;
    if (target && document.activeElement !== target) target.focus();
  }, [safeIndex]);

  // Keyboard while the viewer is up: Escape closes, arrows flip. It listens
  // on the capture phase and marks Escape as handled for as long as the card
  // is on screen, its exit fade included, so a second Escape during the fade
  // can't reach the Node card or side panel under it (escapeAlreadyHandled).
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (!dialogRef.current?.open) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (open) close();
      } else if (!open || (e.target instanceof Element && e.target.closest('[role="slider"]'))) {
        return;
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      }
    }
    document.addEventListener("keydown", handler, true);
    return () => document.removeEventListener("keydown", handler, true);
  }, [open, close, goPrev, goNext]);

  // A finger swipes to the next photo, as in any photo app. Two fingers, or a
  // mostly up and down move, do nothing.
  const swipeFrom = useRef<{ x: number; y: number } | null>(null);

  if (items.length === 0) return null;

  const isImage = item.kind === "photo";
  const isVideo = item.kind === "video";
  const kindWord = isVideo ? "Video" : isImage ? "Photo" : "Item";
  const title = `${kindWord} ${safeIndex + 1} of ${items.length}`;

  function startProgressLoop() {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    function tick() {
      const v = videoRef.current;
      if (!v || v.paused) return;
      const dur = v.duration || 0;
      const cur = v.currentTime;
      setProgress(dur > 0 ? cur / dur : 0);
      rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
  }

  async function handlePlayPause() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      const request = ++attempt.current;
      setFailed(false);
      try {
        if (v.error) v.load();
        await v.play();
      } catch {
        if (videoRef.current !== v || request !== attempt.current) return;
        setPlaying(false);
        setFailed(true);
      }
    } else {
      attempt.current++;
      v.pause();
      setPlaying(false);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    }
  }

  function handleScrub(e: React.MouseEvent<HTMLDivElement>) {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    v.currentTime = ratio * v.duration;
    setProgress(ratio);
  }

  function cycleRate() {
    setRate((r) => {
      const i = PLAYBACK_RATES.indexOf(r);
      return PLAYBACK_RATES[(i + 1) % PLAYBACK_RATES.length];
    });
  }

  return (
    <dialog
      ref={dialogRef}
      data-testid="media-lightbox"
      onKeyDown={keepTab}
      aria-label={title}
      onClose={close}
      onCancel={(e) => {
        // Escape: close through the same path, so the exit motion plays.
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        // A click on the scrim closes; a click on the card does not.
        if (e.target === e.currentTarget && isClickOutsideDialog(e.currentTarget.getBoundingClientRect(), e)) {
          close();
        }
      }}
      className={LIGHTBOX_DIALOG_CLASS}
    >
      <header className={LIGHTBOX_HEAD_CLASS}>
        <h2 className={LIGHTBOX_TITLE_CLASS} data-testid="lightbox-counter">
          {title}
        </h2>
        <DialogCloseButton onClick={close} label="Close media viewer" touchTarget />
      </header>

      <div className={LIGHTBOX_BODY_CLASS}>
        <div className={`${LIGHTBOX_STAGE_CLASS} ${last > 0 ? LIGHTBOX_STAGE_GUTTERS_CLASS : ""}`} data-testid="lightbox-stage"
          onTouchStart={(e) => {
            const touch = e.touches[0];
            swipeFrom.current = e.touches.length === 1 && touch ? { x: touch.clientX, y: touch.clientY } : null;
          }}
          onTouchCancel={() => { swipeFrom.current = null; }}
          onTouchEnd={(e) => {
            const from = swipeFrom.current;
            const touch = e.changedTouches[0];
            swipeFrom.current = null;
            if (!from || !touch) return;
            const dx = touch.clientX - from.x;
            if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(touch.clientY - from.y) * 1.5) return;
            if (dx < 0) goNext();
            else goPrev();
          }}
        >
          {safeIndex > 0 && (
            <button
              ref={prevRef}
              type="button"
              aria-label="Previous item"
              onClick={goPrev}
              data-plain-states
              className={LIGHTBOX_PREV_CLASS}
            >
              <ChevronGlyph direction="left" />
            </button>
          )}

          {failed || !link ? (
            <div className="pointer-events-none absolute inset-x-14 z-10 grid justify-items-center gap-3 text-center text-sm text-[var(--ink)]">
              <p role="alert">
                {!link ? (isImage ? "Photo unavailable." : "Video unavailable.")
                  : isVideo ? "Couldn’t play this video. Press Play to retry."
                  : loadFailedWords("Couldn’t open this photo")}
              </p>
              {link && isImage ? (
                <button type="button" onClick={tryAgain} className={`${buttonClass("ghost")} pointer-events-auto phone:min-h-11`}>
                  Try again
                </button>
              ) : null}
            </div>
          ) : null}
          {isImage && (
            <img
              key={`${item.id} ${tries}`}
              src={link ?? undefined}
              onError={onLinkFailed}
              alt=""
              className={LIGHTBOX_IMAGE_CLASS}
              style={failed || !link ? { display: "none" } : CHECKERBOARD_STYLE}
              data-testid="lightbox-image"
            />
          )}
          {isVideo && (
            <video
              ref={videoRef}
              key={item.id}
              src={link ?? undefined}
              className={LIGHTBOX_VIDEO_CLASS}
              playsInline
              preload="metadata"
              data-testid="lightbox-video"
              onPlaying={() => { setFailed(false); setPlaying(true); startProgressLoop(); }}
              onPause={() => setPlaying(false)}
              onError={onLinkFailed}
              onEnded={() => {
                setPlaying(false);
                setProgress(1);
              }}
            />
          )}

          {safeIndex < last && (
            <button
              ref={nextRef}
              type="button"
              aria-label="Next item"
              onClick={goNext}
              data-plain-states
              className={LIGHTBOX_NEXT_CLASS}
            >
              <ChevronGlyph direction="right" />
            </button>
          )}
        </div>

        {isVideo && (
          <div className={LIGHTBOX_VIDEO_ROW_CLASS}>
            <button
              type="button"
              onClick={handlePlayPause}
              disabled={!item.signedUrl}
              aria-label={playing ? "Pause" : "Play"}
              className={LIGHTBOX_VIDEO_BUTTON_CLASS}
            >
              <MorphIcon icon={playing ? Pause : Play} size={16} strokeWidth={2} fill="currentColor" reducedMotion="user" />
            </button>
            <div
              onClick={handleScrub}
              onKeyDown={(event) => {
                const video = videoRef.current;
                if (!video) return;
                // Arrows on this slider must not navigate the gallery.
                if (event.key === "ArrowLeft" || event.key === "ArrowRight") event.stopPropagation();
                const next = seekByKey(event.key, video.currentTime, video.duration);
                if (next === null) return;
                event.preventDefault();
                event.stopPropagation();
                video.currentTime = next;
                setProgress(next / video.duration);
              }}
              role="slider"
              aria-label="Video scrubber"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
              tabIndex={0}
              className={LIGHTBOX_SCRUBBER_CLASS}
              data-testid="lightbox-scrubber"
            >
              <div className={LIGHTBOX_TRACK_CLASS}>
                <div className={LIGHTBOX_TRACK_FILL_CLASS} style={{ width: `${progress * 100}%` }} />
              </div>
            </div>
            <button
              type="button"
              onClick={cycleRate}
              aria-label={`Playback speed ${rate}x`}
              className={LIGHTBOX_VIDEO_BUTTON_CLASS}
              data-testid="lightbox-rate"
            >
              {rate}×
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}

/** Survey's 16px chevron (src/Icons.jsx chevronLeft / chevronRight). */
function ChevronGlyph({ direction }: { direction: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" aria-hidden="true">
      <path
        d={direction === "left" ? "M15 18L9 12L15 6" : "M9 18L15 12L9 6"}
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
