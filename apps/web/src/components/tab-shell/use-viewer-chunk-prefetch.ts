"use client";

import { useEffect } from "react";

// Fallback for browsers without requestIdleCallback (Safari).
const PREFETCH_FALLBACK_DELAY_MS = 1500;

// The walkthrough viewer client chunk is loaded on demand (next/dynamic in
// tab-shell.tsx) so it stays off the home/auth first-load path. Prefetch it
// once the main thread is idle so the chunk is already warm when the user
// opens their first walkthrough tab.
export function useViewerChunkPrefetch() {
  useEffect(() => {
    const prefetch = () => {
      void import("@/components/viewer/walkthrough-viewer");
    };
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(prefetch, { timeout: 5000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = window.setTimeout(prefetch, PREFETCH_FALLBACK_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
}
