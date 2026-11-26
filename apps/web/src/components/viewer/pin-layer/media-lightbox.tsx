"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaRecord } from "@/lib/walkthroughs";
import { Pause, Play } from "lucide";
import { MorphIcon } from "morphicons/react";

const PLAYBACK_RATES = [1, 1.5, 2] as const;
type PlaybackRate = (typeof PLAYBACK_RATES)[number];

export type MediaLightboxProps = {
  open: boolean;
  items: MediaRecord[];
  initialIndex: number;
  onClose: () => void;
};

/**
 * Click-to-expand lightbox for the photo + video gallery (03.5-09g).
 *
 * Renders an HTMLDialogElement-based modal that fills ~80% of the viewport
 * with the active media item; users can flip prev/next, and videos get a
 * play/pause + scrub bar + 1×/1.5×/2× speed toggle. Closes on Escape, ×
 * button, or backdrop click.
 *
 * Keeps lightbox local-state only — gallery navigation here does NOT touch
 * the underlying carousel index in the popup/sidebar.
 */
export function MediaLightbox({
  open,
  items,
  initialIndex,
  onClose,
}: MediaLightboxProps) {
  return (
    <MediaLightboxDialog
      key={open ? `open:${initialIndex}` : "closed"}
      open={open}
      items={items}
      initialIndex={initialIndex}
      onClose={onClose}
    />
  );
}

function MediaLightboxDialog({
  open,
  items,
  initialIndex,
  onClose,
}: MediaLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const rafRef = useRef<number | null>(null);
  const [index, setIndex] = useState(initialIndex);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [rate, setRate] = useState<PlaybackRate>(1);

  // showModal / close lifecycle — mirrors audio-attach-modal pattern.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  // Stop video when navigating away from a video item or closing.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    v.currentTime = 0;
    setPlaying(false);
    setProgress(0);
  }, [index, open]);

  // Apply the playback rate whenever it changes (or the video element re-mounts).
  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate, index]);

  // Cancel any pending rAF on unmount.
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const close = useCallback(() => {
    if (videoRef.current) videoRef.current.pause();
    setPlaying(false);
    onClose();
  }, [onClose]);

  // Keyboard navigation while open: Escape closes, arrows flip.
  useEffect(() => {
    if (!open) return;
    function handler(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "ArrowLeft") {
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight") {
        setIndex((i) => Math.min(items.length - 1, i + 1));
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, items.length, close]);

  if (items.length === 0) return null;

  const safeIndex = Math.min(Math.max(0, index), items.length - 1);
  const item = items[safeIndex];
  const isImage = item.kind === "photo";
  const isVideo = item.kind === "video";

  function startProgressLoop() {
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

  function handlePlayPause() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play();
      setPlaying(true);
      startProgressLoop();
    } else {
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
    if (!v || !v.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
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
      onClose={close}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="m-0 h-full w-full max-h-none max-w-none bg-neutral-900 p-0 text-white"
    >
      {/* Stage area — clicking the dialog backdrop closes; clicking the
          centered content does NOT. */}
      <div className="flex h-full w-full items-center justify-center" onClick={(e) => e.stopPropagation()}>
        {/* Close button (top-right). */}
        <button
          type="button"
          onClick={close}
          aria-label="Close media viewer"
          className="absolute top-3 right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-[20px] text-white hover:bg-black/80"
        >
          ×
        </button>

        {/* Prev / Next chevrons (only when >1 item). */}
        {items.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous item"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              disabled={safeIndex === 0}
              className="absolute left-4 top-1/2 z-10 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-2xl text-white enabled:hover:bg-black/80 disabled:cursor-not-allowed disabled:opacity-30"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Next item"
              onClick={() => setIndex((i) => Math.min(items.length - 1, i + 1))}
              disabled={safeIndex === items.length - 1}
              className="absolute right-4 top-1/2 z-10 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-2xl text-white enabled:hover:bg-black/80 disabled:cursor-not-allowed disabled:opacity-30"
            >
              ›
            </button>
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-[12px] tabular-nums">
              {safeIndex + 1} / {items.length}
            </div>
          </>
        )}

        {/* Media stage — image or video at ~80% of the viewport. */}
        <div className="flex max-h-[80vh] max-w-[80vw] flex-col items-center justify-center gap-3">
          {isImage && (
            // 03.5-09j: checkerboard backing so transparent images (SVG /
            // PNG with alpha) are legible — without it the dark backdrop
            // bled through and the user couldn't tell the foreground from
            // the wash. Standard image-viewer pattern.
            <div
              className="rounded-md p-1"
              style={{
                backgroundImage:
                  "linear-gradient(45deg, #4b5563 25%, transparent 25%), linear-gradient(-45deg, #4b5563 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #4b5563 75%), linear-gradient(-45deg, transparent 75%, #4b5563 75%)",
                backgroundSize: "16px 16px",
                backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0",
                backgroundColor: "#374151",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- lightbox media uses signed runtime URLs. */}
              <img
                src={item.signedUrl ?? ""}
                alt=""
                className="max-h-[78vh] max-w-[78vw] block object-contain"
                data-testid="lightbox-image"
              />
            </div>
          )}
          {isVideo && (
            <>
              <video
                ref={videoRef}
                src={item.signedUrl ?? ""}
                className="max-h-[72vh] max-w-[80vw] rounded-md object-contain"
                playsInline
                preload="metadata"
                data-testid="lightbox-video"
                onEnded={() => {
                  setPlaying(false);
                  setProgress(1);
                }}
              />
              {/* Scrubber + play/pause + speed toggle */}
              <div className="flex w-full items-center gap-3 px-2">
                <button
                  type="button"
                  onClick={handlePlayPause}
                  aria-label={playing ? "Pause" : "Play"}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-white/90 text-black hover:bg-white"
                >
                  <MorphIcon icon={playing ? Pause : Play} size={16} strokeWidth={2} fill="currentColor" reducedMotion="user" />
                </button>
                <div
                  onClick={handleScrub}
                  role="slider"
                  aria-label="Video scrubber"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress * 100)}
                  tabIndex={0}
                  className="relative h-1.5 flex-1 cursor-pointer rounded-full bg-white/20"
                  data-testid="lightbox-scrubber"
                >
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-white"
                    style={{ width: `${progress * 100}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={cycleRate}
                  aria-label={`Playback speed ${rate}x`}
                  className="flex-shrink-0 rounded-md bg-white/15 px-2.5 py-1 text-[12px] tabular-nums hover:bg-white/25"
                  data-testid="lightbox-rate"
                >
                  {rate}×
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
