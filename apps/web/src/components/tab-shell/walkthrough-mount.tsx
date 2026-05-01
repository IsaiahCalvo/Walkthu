"use client";

import { useLayoutEffect } from "react";
import type { WalkthroughDetails } from "@/lib/walkthroughs";

declare global {
  interface WindowEventMap {
    "walkthrough.payload": CustomEvent<WalkthroughDetails>;
  }
}

// Server-rendered route component (`/walkthroughs/[id]/page.tsx`) renders this
// instead of `<WalkthroughViewer>`. We hand the freshly-fetched details up to
// the always-mounted `<TabShell>` via a custom event so the heavy viewer tree
// can live in the layout — never unmounted on tab switch. Returns null.
//
// useLayoutEffect (not useEffect) so the dispatch happens before the browser
// paints — the parent registers the payload synchronously and the active
// viewer is visible on the very first paint after navigation, with no flash.
export function WalkthroughMount({ details }: { details: WalkthroughDetails }) {
  useLayoutEffect(() => {
    window.dispatchEvent(
      new CustomEvent("walkthrough.payload", { detail: details }),
    );
  }, [details]);
  return null;
}
