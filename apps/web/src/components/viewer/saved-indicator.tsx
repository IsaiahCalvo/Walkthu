"use client";

import { useEffect, useState } from "react";

type Props = { savedAt: number | null };

function format(deltaMs: number): string {
  if (deltaMs < 60_000) return "saved just now";
  const minutes = Math.floor(deltaMs / 60_000);
  if (minutes < 60) return `saved ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `saved ${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "saved 1 day ago" : `saved ${days} days ago`;
}

export function SavedIndicator({ savedAt }: Props) {
  // React 19's react-hooks/purity rule forbids calling Date.now() during
  // render. Instead, hold the most recent "now" in state and update it from
  // a 30s setInterval — this keeps the render pure and matches the UI-SPEC
  // tick cadence ("saved just now" → ages every 30s).
  //
  // We seed `now` from `savedAt` itself when present so the first render
  // shows delta=0 → "saved just now" (matching the UI-SPEC) WITHOUT a
  // synchronous setState inside the effect (react-hooks/set-state-in-effect
  // would otherwise reject `setNow(Date.now())` at the top of the effect).
  // The 30s interval drives all subsequent updates.
  const [now, setNow] = useState<number | null>(savedAt);

  // If `savedAt` changes (e.g., the user just saved again), seed `now` to
  // the new savedAt during render — React 19 treats this as a "reset on
  // prop change" idiomatic pattern (single render, no cascade).
  const [lastSeenSavedAt, setLastSeenSavedAt] = useState<number | null>(
    savedAt,
  );
  if (savedAt !== lastSeenSavedAt) {
    setLastSeenSavedAt(savedAt);
    setNow(savedAt);
  }

  useEffect(() => {
    if (savedAt === null) return;
    // External-subscription pattern: setNow is invoked from setInterval's
    // callback, which the react-hooks rule explicitly permits ("calling
    // setState in a callback function when external state changes").
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [savedAt]);

  if (savedAt === null || now === null) return null;

  return (
    <span
      data-testid="saved-indicator"
      className="text-[12px] text-[var(--text-muted)]"
    >
      {format(now - savedAt)}
    </span>
  );
}
