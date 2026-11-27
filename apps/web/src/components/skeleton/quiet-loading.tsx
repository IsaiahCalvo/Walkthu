/**
 * Survey's QuietLoading (its components/QuietLoading.jsx), the standard
 * Walkthru matches (KAL-850). Opening a file draws NO fake page (a
 * letter-shaped placeholder lies about landscape or odd sizes): only a thin
 * grey bar over an "Opening <name>…" caption. Any other wait is the caption
 * alone. Both wait 300ms, then fade in, so a fast open shows nothing.
 *
 * An open can pass through several of these in a row (the app shell, the
 * viewer code arriving, the file parsing). They count as ONE: a QuietLoading
 * that mounts while another is up, or right after one went away, keeps the
 * first one's clock, so it never blinks off and back on or restarts its wait.
 */
import { type CSSProperties, useEffect, useState } from "react";
import "./skeleton.css";

export const QUIET_LOADING_SHOW_AFTER_MS = 300;
// A gap shorter than this between two loading states still counts as one.
export const QUIET_LOADING_CONTINUITY_MS = 400;

let mountedCount = 0;
let startedAt = 0;
let lastGoneAt = Number.NEGATIVE_INFINITY;

const now = () =>
  typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();

/** How long (ms) the bar and words still wait. Negative once the wait is over. */
export function resolveQuietLoadingDelay({
  startedAtMs,
  nowMs,
  showAfterMs = QUIET_LOADING_SHOW_AFTER_MS,
}: {
  startedAtMs: number;
  nowMs: number;
  showAfterMs?: number;
}) {
  return Math.round(showAfterMs - (nowMs - startedAtMs));
}

/** Whether a new loading state continues the one before it. */
export function continuesQuietLoading({
  mounted,
  lastGoneAtMs,
  nowMs,
  continuityMs = QUIET_LOADING_CONTINUITY_MS,
}: {
  mounted: number;
  lastGoneAtMs: number;
  nowMs: number;
  continuityMs?: number;
}) {
  return mounted > 0 || nowMs - lastGoneAtMs <= continuityMs;
}

/** "Opening Site plan…": the file's own name, without ".pdf". */
export function openingLabel(name?: string | null) {
  const base = String(name ?? "").trim().replace(/\.pdf$/i, "").trim();
  return base ? `Opening ${base}…` : "Opening…";
}

export function QuietLoading({
  label = "Loading…",
  fill = true,
  className = "",
  style,
  testId,
}: {
  label?: string;
  /** data-testid for the wrapper. */
  testId?: string;
  /** Cover the nearest positioned box (Survey's default); off to sit in flow. */
  fill?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const [delayMs] = useState(() => {
    const t = now();
    if (!continuesQuietLoading({ mounted: mountedCount, lastGoneAtMs: lastGoneAt, nowMs: t })) {
      startedAt = t;
    }
    return resolveQuietLoadingDelay({ startedAtMs: startedAt, nowMs: t });
  });
  useEffect(() => {
    mountedCount += 1;
    return () => {
      mountedCount -= 1;
      if (mountedCount === 0) lastGoneAt = now();
    };
  }, []);
  const opening = label.startsWith("Opening");
  const wait = { animationDelay: `${delayMs}ms` };
  return (
    <div
      role="status"
      aria-live="polite"
      data-quiet-loading="true"
      data-testid={testId}
      className={className}
      style={{
        ...(fill ? { position: "absolute", inset: 0 } : null),
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
        ...style,
      }}
    >
      {opening ? (
        <div className="quiet-loading-stack">
          <span aria-hidden="true" className="quiet-loading-bar" style={wait} />
          <span className="quiet-loading-text" style={wait}>
            {label}
          </span>
        </div>
      ) : (
        <span className="quiet-loading-text" style={wait}>
          {label}
        </span>
      )}
    </div>
  );
}
