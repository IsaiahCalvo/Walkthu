"use client";

import { useEffect, useState } from "react";
import type { MediaRecord } from "@/lib/walkthroughs";
import { dropSteadyMediaLink, steadyMediaLink } from "./steady-media-link";

/**
 * A photo's or video's link for a small picture. `broken` when no link opens
 * it (no connection, or the file is gone): the caller shows an icon, never the
 * browser's own broken picture. It is tried again when the connection is back.
 */
export function useMediaLink(item: MediaRecord) {
  const [tries, setTries] = useState(0);
  const [brokenId, setBrokenId] = useState<string | null>(null);
  const link = steadyMediaLink(item);
  const broken = !link || brokenId === item.id;
  useEffect(() => {
    if (!brokenId) return;
    const again = () => {
      setBrokenId(null);
      setTries((n) => n + 1);
    };
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [brokenId]);
  return {
    link,
    broken,
    /** For the picture's key: a new one loads it again. */
    tries,
    onError: () => {
      if (dropSteadyMediaLink(item)) setTries((n) => n + 1);
      else setBrokenId(item.id);
    },
  };
}
