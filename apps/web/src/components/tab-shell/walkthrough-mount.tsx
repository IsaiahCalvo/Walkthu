"use client";

import { useEffect } from "react";
import type { WalkthroughDetails } from "@/lib/walkthroughs";

declare global {
  interface WindowEventMap {
    "walkthrough.payload": CustomEvent<WalkthroughDetails>;
  }
  interface Window {
    __walkthroughPayloadRegistry?: Map<string, WalkthroughDetails>;
  }
}

// Server-rendered route component (`/walkthroughs/[id]/page.tsx`) renders this
// instead of `<WalkthroughViewer>`. We hand the freshly-fetched details up to
// the always-mounted `<TabShell>` via a custom event so the heavy viewer tree
// can live in the layout — never unmounted on tab switch. Returns null.
//
// Dispatch once immediately and once after the current effect batch. That makes
// refresh/deep-link loads resilient if the parent listener mounts a tick later.
export function WalkthroughMount({ details }: { details: WalkthroughDetails }) {
  useEffect(() => {
    let cancelled = false;
    const deliver = () => {
      if (cancelled) return;
      (window.__walkthroughPayloadRegistry ??= new Map()).set(
        details.id,
        details,
      );
      window.dispatchEvent(
        new CustomEvent("walkthrough.payload", { detail: details }),
      );
    };
    deliver();
    const id = window.setTimeout(deliver, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [details]);
  return null;
}
