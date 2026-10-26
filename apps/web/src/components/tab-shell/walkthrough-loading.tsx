"use client";

import type { CSSProperties } from "react";
import QuietLoading, { openingLabel } from "@/components/viewer/survey/components/QuietLoading";

export function WalkthroughLoading({ name }: { name?: string }) {
  return (
    <div
      data-testid="walkthrough-viewer"
      data-loading="true"
      aria-busy="true"
      aria-label="Loading walkthrough"
      className="viewer-editorial flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]"
      style={{ "--text-3": "var(--text-muted)", "--text-2": "var(--text-secondary)" } as CSSProperties}
    >
      <div className="h-[37px] shrink-0 border-b border-[var(--border-1)] bg-[var(--bg-chrome)]" aria-hidden="true" />
      <div className="relative mx-12 min-h-0 flex-1" data-loading-canvas>
        <QuietLoading label={name ? openingLabel(name) : undefined} style={undefined} />
      </div>
      <div className="h-[49px] shrink-0 border-t border-[var(--border-1)] bg-[var(--bg-chrome)]" aria-hidden="true" />
    </div>
  );
}
