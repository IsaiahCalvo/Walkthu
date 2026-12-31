"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useBackLayer } from "@/lib/back-layer";
import { useLightPopover } from "@/lib/dismiss-rules";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { readMicLevel, type MicLevel } from "./mic-level";
import { formatElapsed } from "./recording-toggle-model";
import { otherDevicesText } from "./recording-toggle-view";
import { leavingProps, useExitPresence } from "./use-exit-presence";

/**
 * Recording on the phone's bottom dock, in its left place (KAL-948), as the
 * native Walkthru app's dock carries Record on one side (apps/mobile
 * CaptureScreen.tsx, recordPill). Walkthru has no Spaces, so the web dock's
 * left place was empty and the one-row header had no room for it.
 *
 *  - At rest it is the native pill: a red dot and "Record". A tap starts.
 *  - While recording it turns red and shows the live level and the time, so
 *    the state is always in view. A tap opens a small menu above it with
 *    Pause (or Resume) and Stop Walkthrough, so both stay in reach.
 *  - A take running on another screen reads "Elsewhere"; its menu says so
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
  /** Left out where the recorder can't pause (the phone app's own recorder). */
  onPause?: () => void;
  onResume?: () => void;
  onStop: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // The menu is only for a take: it shuts on its own when the take ends.
  const hasMenu = isRecording || (recordingElsewhere && Boolean(onEndElsewhere));
  const open = menuOpen && hasMenu;
  const [shown, leaving] = useExitPresence(open);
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

  // The phone app records without a pause: say only what the menu offers.
  const canPause = Boolean(onPause && onResume);
  const label =
    state === "recording" ? (canPause ? "Recording. Pause or stop" : "Recording. Stop")
      : state === "paused" ? (canPause ? "Recording paused. Resume or stop" : "Recording paused. Stop")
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
          data-testid="dock-recording-menu"
          data-menu-motion="up"
          {...leavingProps(leaving)}
          onKeyDown={menuKeys}
          className="phone-viewer-dock__record-menu"
        >
          <p className="phone-viewer-dock__record-heading">
            {state === "elsewhere"
              ? "Recording on another screen"
              : `${state === "paused" ? "Paused" : "Recording"} · ${elapsed}`}
            {devices && state !== "elsewhere" ? <span>{devices.long}</span> : null}
          </p>
          {state === "elsewhere" ? (
            <button
              type="button"
              role="menuitem"
              disabled={isPending}
              className="menu-row phone-viewer-dock__record-row"
              onClick={() => pick(() => onEndElsewhere?.())}
            >
              End it
            </button>
          ) : (
            <>
              {onPause && onResume ? (
                <button
                  type="button"
                  role="menuitem"
                  disabled={isPending}
                  className="menu-row phone-viewer-dock__record-row"
                  onClick={() => pick(isPaused ? onResume : onPause)}
                >
                  {isPaused ? "Resume" : "Pause"}
                </button>
              ) : null}
              <button
                type="button"
                role="menuitem"
                disabled={isPending}
                aria-label="Stop Walkthrough"
                data-danger="true"
                className="menu-row phone-viewer-dock__record-row"
                onClick={() => pick(onStop)}
              >
                Stop Walkthrough
              </button>
            </>
          )}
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
