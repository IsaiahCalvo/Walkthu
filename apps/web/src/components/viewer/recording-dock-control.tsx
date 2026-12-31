"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useBackLayer } from "@/lib/back-layer";
import { useLightPopover } from "@/lib/dismiss-rules";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { iconPlay, iconStop } from "@/vendor/survey-look/suiteIcons.js";
import { readMicLevel, type MicLevel } from "./mic-level";
import { formatElapsed } from "./recording-toggle-model";
import { otherDevicesText } from "./recording-toggle-view";
import { leavingProps, PANEL_EXIT_MS, useExitPresence } from "./use-exit-presence";

/**
 * Recording on the phone's bottom dock, in its right place (KAL-948,
 * KAL-1080): the one-row header has no room for it.
 *
 *  - At rest it is the native pill: a red dot and "Record". A tap starts.
 *  - While recording it turns red and shows the live level and the time, so
 *    the state is always in view. A tap slides a small card up out of the
 *    bar, in the bottom right corner, with Pause (or Resume) and End
 *    recording side by side. A pick, or a tap elsewhere, slides it back.
 *  - A take running on another screen reads "Elsewhere"; its card says so
 *    and offers End it where the screen may end it.
 *  - Saving a take keeps the pill's size with a spinner in place of the dot.
 *  - On the narrowest phones the word goes and the dot stays
 *    (phone-viewer-dock.css); the name is always the full one.
 */
export function RecordingDockControl({
  isRecording,
  recordingElsewhere = false,
  onEndElsewhere,
  isPaused,
  displayedLevel,
  elapsedMs,
  isPending,
  isUploading,
  otherDevices = [],
  ownDeviceLabel = null,
  onStart,
  onPause,
  onResume,
  onStop,
}: {
  isRecording: boolean;
  recordingElsewhere?: boolean;
  onEndElsewhere?: () => void;
  isPaused: boolean;
  displayedLevel: MicLevel;
  elapsedMs: number;
  isPending: boolean;
  isUploading: boolean;
  otherDevices?: readonly { recordingId: string; label: string; paused: boolean }[];
  ownDeviceLabel?: string | null;
  onStart: () => void;
  /** Left out where the recorder can't pause (older builds of the phone app). */
  onPause?: () => void;
  onResume?: () => void;
  onStop: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // The card is only for a take: it shuts on its own when the take ends.
  const hasMenu = isRecording || (recordingElsewhere && Boolean(onEndElsewhere));
  const open = menuOpen && hasMenu;
  const [shown, leaving] = useExitPresence(open, PANEL_EXIT_MS);
  // A picked Pause must not read Resume while its card slides away.
  const [offersResume, setOffersResume] = useState(isPaused);
  if (open && offersResume !== isPaused) setOffersResume(isPaused);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const close = useCallback(() => setMenuOpen(false), []);
  const menuKeys = useMenuKeyboard({ open, menuRef, triggerRef, onClose: close });
  useBackLayer(open, close);
  useLightPopover(open, {
    refs: [rootRef],
    close: (reason) => {
      setMenuOpen(false);
      if (reason === "escape") triggerRef.current?.focus({ preventScroll: true });
    },
  });

  const devices = otherDevicesText(otherDevices, isRecording, ownDeviceLabel);
  const elapsed = formatElapsed(elapsedMs);
  const pick = (action: () => void) => {
    setMenuOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
    action();
  };

  let state: "idle" | "recording" | "paused" | "elsewhere" = "idle";
  if (isRecording) state = isPaused ? "paused" : "recording";
  else if (recordingElsewhere) state = "elsewhere";

  // Say only what the card offers.
  const canPause = Boolean(onPause && onResume);
  const label =
    state === "recording" ? (canPause ? "Recording. Pause or end" : "Recording. End")
      : state === "paused" ? (canPause ? "Recording paused. Resume or end" : "Recording paused. End")
        : state === "elsewhere" ? "Recording on another screen"
          : isUploading ? "Saving the recording"
            : otherDevices.length > 0 ? "Start recording here too" : "Start recording";

  return (
    <div ref={rootRef} className="phone-viewer-dock__record-wrap" data-testid="recording-toggle">
      {shown ? (
        <div
          ref={menuRef}
          role={leaving ? undefined : "menu"}
          aria-label={leaving ? undefined : "Recording"}
          aria-orientation={leaving ? undefined : "horizontal"}
          data-testid="dock-recording-menu"
          // It places itself, and its slide would be read as off the screen.
          data-keep-on-screen="off"
          {...leavingProps(leaving)}
          onKeyDown={menuKeys}
          className="phone-viewer-dock__record-card"
        >
          {state === "elsewhere" || devices ? (
            <p className="phone-viewer-dock__record-note">
              {state === "elsewhere" ? "Recording on another screen" : devices?.long}
            </p>
          ) : null}
          <div className="phone-viewer-dock__record-actions">
            {state !== "elsewhere" && onPause && onResume ? (
              <button
                type="button"
                role="menuitem"
                disabled={isPending}
                className="phone-viewer-dock__record-action"
                data-plain-states=""
                data-action="pause"
                onClick={() => pick(isPaused ? onResume : onPause)}
              >
                {offersResume ? <Glyph html={PLAY} /> : <PauseGlyph />}
                {offersResume ? "Resume" : "Pause"}
              </button>
            ) : null}
            <button
              type="button"
              role="menuitem"
              disabled={isPending}
              className="phone-viewer-dock__record-action"
              data-plain-states=""
              data-action="end"
              onClick={() => pick(state === "elsewhere" ? () => onEndElsewhere?.() : onStop)}
            >
              <Glyph html={STOP} />
              {state === "elsewhere" ? "End it" : "End recording"}
            </button>
          </div>
        </div>
      ) : null}
      <button
        ref={triggerRef}
        type="button"
        data-testid="dock-recording"
        data-state={state}
        className="phone-viewer-dock__record"
        aria-label={label}
        aria-haspopup={hasMenu ? "menu" : undefined}
        aria-expanded={hasMenu ? open : undefined}
        aria-busy={isUploading || undefined}
        disabled={state === "idle" ? isPending || isUploading : state === "elsewhere" ? !hasMenu : false}
        onClick={() => {
          if (hasMenu) setMenuOpen((value) => !value);
          else onStart();
        }}
      >
        {isUploading && state === "idle" ? (
          <span aria-hidden="true" className="phone-viewer-dock__record-spinner" />
        ) : state === "recording" || state === "paused" ? (
          <RecordLevel level={displayedLevel} paused={state === "paused"} />
        ) : (
          <span aria-hidden="true" className="phone-viewer-dock__record-dot" />
        )}
        <span aria-hidden="true" className="phone-viewer-dock__record-words">
          {state === "recording" || state === "paused"
            ? elapsed
            : state === "elsewhere" ? "Elsewhere" : "Record"}
        </span>
        {devices && state !== "elsewhere" ? (
          <span aria-hidden="true" className="phone-viewer-dock__record-devices">{devices.short}</span>
        ) : null}
      </button>
    </div>
  );
}

// One object each: a new one is written into the page again on every draw, and
// the clock draws four times a second.
const PLAY = { __html: iconPlay.body };
const STOP = { __html: iconStop.body };

function Glyph({ html }: { html: { __html: string } }) {
  return <svg aria-hidden="true" width={20} height={20} viewBox="0 0 24 24" dangerouslySetInnerHTML={html} />;
}

function PauseGlyph() {
  return (
    <svg aria-hidden="true" width={20} height={20} viewBox="0 0 24 24" fill="currentColor">
      <rect x="7" y="5.5" width="3.5" height="13" rx="1" />
      <rect x="13.5" y="5.5" width="3.5" height="13" rx="1" />
    </svg>
  );
}

/** The native pill's three level bars (CaptureScreen.tsx RecordLevel). */
function RecordLevel({ level, paused }: { level: MicLevel; paused: boolean }) {
  const barsRef = useRef<HTMLSpanElement>(null);
  const live = typeof level === "function" && !paused;
  useEffect(() => {
    if (!live) return;
    let frame = requestAnimationFrame(function draw() {
      const now = readMicLevel(level);
      Array.from(barsRef.current?.children ?? []).forEach((bar, index) => {
        (bar as HTMLElement).style.height = barHeight(now, index);
      });
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [level, live]);
  if (paused) {
    return (
      <span aria-hidden="true" className="phone-viewer-dock__record-level" data-paused="">
        <span />
        <span />
      </span>
    );
  }
  const still = typeof level === "function" ? 0 : level;
  return (
    <span ref={barsRef} aria-hidden="true" className="phone-viewer-dock__record-level">
      {[0, 1, 2].map((bar) => (
        // Live bars are drawn by the frame loop above; a new key hands them back when it stops.
        <span key={live ? `live-${bar}` : bar} style={live ? undefined : { height: barHeight(still, bar) }} />
      ))}
    </span>
  );
}

function barHeight(level: number, bar: number) {
  return `${3 + 9 * Math.min(1, Math.max(0, level * 1.4 - bar * 0.25))}px`;
}
