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
  const [downloadError,setDownloadError] = useState<string | null>(null);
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
      {downloadError ? <div role="alert" className="absolute z-[90] bottom-full left-2 mb-2 w-64 rounded border border-[var(--border-2)] bg-[var(--bg-chrome)] p-2 text-xs">{downloadError}<button type="button" aria-label="Dismiss download error" onClick={()=>setDownloadError(null)} className="ml-2">×</button></div> : null}
        <div
            hidden={!menuOpen}
            role="menu"
            aria-label="Share or download"
            className="absolute bottom-full left-2 z-[90] mb-2 w-44 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-1 shadow-[0_12px_30px_rgba(0,0,0,0.55)]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                setShareOpen(true);
              }}
              className="flex h-9 w-full items-center gap-2 rounded px-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)]"
            >
              <ShareIcon className="h-4 w-4" />
              Share walkthrough
            </button>
            <div className="[&_button]:h-9 [&_button]:w-full [&_button]:justify-start [&_button]:border-0 [&_button]:bg-transparent [&_button]:px-2 [&_button]:text-xs">
              <PdfExportButton
                walkthroughId={walkthroughId}
                floors={floors}
                activeFloorId={activeFloorId}
                title={title}
                onRequestError={setDownloadError}
              />
            </div>
          </div>
        <button
          type="button"
          aria-label="Share or download"
          aria-expanded={menuOpen}
          title="Share or download"
          onClick={() => setMenuOpen((open) => !open)}
          className="flex h-10 w-10 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
        >
          <ShareIcon className="h-5 w-5" />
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

function ShareIcon({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" />
    </svg>
  );
}
