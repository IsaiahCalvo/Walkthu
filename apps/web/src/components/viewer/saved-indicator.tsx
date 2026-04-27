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
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  if (savedAt === null) return null;

  return (
    <span
      data-testid="saved-indicator"
      className="text-[12px] text-[var(--text-muted)]"
    >
      {format(Date.now() - savedAt)}
    </span>
  );
}
