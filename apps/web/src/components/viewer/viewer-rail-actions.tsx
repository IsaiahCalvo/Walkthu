"use client";

import { useEffect, useRef, useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import { PdfExportButton } from "./pdf-export-button";
import { ShareModal } from "./share-modal";

type Props = {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
};

export function ViewerRailActions({
  walkthroughId,
  title,
  floors,
  activeFloorId,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  return (
    <>
      <div ref={rootRef} className="relative flex justify-center">
        {menuOpen ? (
          <div
            role="menu"
            aria-label="Download and share"
            className="absolute bottom-full left-2 z-[90] mb-2 w-44 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-1 shadow-[0_12px_30px_rgba(0,0,0,0.55)]"
          >
            <div className="[&_button]:h-9 [&_button]:w-full [&_button]:justify-start [&_button]:border-0 [&_button]:bg-transparent [&_button]:px-2 [&_button]:text-xs">
              <PdfExportButton
                walkthroughId={walkthroughId}
                floors={floors}
                activeFloorId={activeFloorId}
                title={title}
              />
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                setShareOpen(true);
              }}
              className="flex h-9 w-full items-center gap-2 rounded px-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)]"
            >
              <ShareIcon />
              Share
            </button>
          </div>
        ) : null}
        <button
          type="button"
          aria-label="Download and share"
          aria-expanded={menuOpen}
          title="Download and share"
          onClick={() => setMenuOpen((open) => !open)}
          className="flex h-10 w-10 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
        >
          <CombinedActionIcon />
        </button>
      </div>
      <ShareModal
        walkthroughId={walkthroughId}
        open={shareOpen}
        onClose={() => setShareOpen(false)}
      />
    </>
  );
}

function CombinedActionIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v11m0 0 4-4m-4 4-4-4M5 18v2h14v-2" />
      <circle cx="18.5" cy="5.5" r="2" fill="var(--bg-chrome)" />
      <path d="m16.8 6.5-3 1.8m3-3.8-3-1.8" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" />
    </svg>
  );
}
