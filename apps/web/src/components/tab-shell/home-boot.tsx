"use client";

import { useLayoutEffect, useState } from "react";
import { onFrameReady } from "@/lib/boot-frame";
import { HomeSkeleton } from "@/components/upload/home/home-skeleton";

/**
 * Home while the account check runs: index.html's frame has no words, and on
 * a slow network that check can take seconds, so this draws the real side
 * menu, the title and grey rows behind the app, under the tab strip's room.
 * It goes in the same paint the workspace's own frame comes up (KAL-976).
 */
export function HomeBoot({ active }: { active: boolean }) {
  const [shown, setShown] = useState(active);
  useLayoutEffect(() => (shown ? onFrameReady(() => setShown(false)) : undefined), [shown]);
  if (!shown) return null;
  return (
    <div className="app-viewport" data-home-boot="">
      {/* The tab strip's size (tab-strip.tsx); a phone's Home has none. */}
      <div aria-hidden="true" className="viewer-editorial h-[33px] shrink-0 border-b border-[var(--border-1)] bg-[var(--bg-chrome)] pointer-coarse:h-11 max-md:h-11 phone:hidden" />
      <div className="relative min-h-0 flex-1">
        <HomeSkeleton />
      </div>
    </div>
  );
}
