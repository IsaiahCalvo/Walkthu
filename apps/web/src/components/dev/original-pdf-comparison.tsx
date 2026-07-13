"use client";

import { useRef, useState } from "react";
import { PdfRenderer, type PdfRendererHandle } from "@/components/viewer/pdf-renderer";

type Props = {
  assetId: string;
  documentName: string;
};

export function OriginalPdfComparison({ assetId, documentName }: Props) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<PdfRendererHandle | null>(null);
  const [scale, setScale] = useState(1);
  const [pageCount, setPageCount] = useState(0);

  const commitScale = (nextScale: number) => {
    const clamped = Math.max(0.5, Math.min(4, Math.round(nextScale * 100) / 100));
    setScale(clamped);
    window.setTimeout(() => rendererRef.current?.commitSettle(clamped), 180);
  };

  return (
    <main className="flex h-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="flex h-12 items-center justify-between border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-4">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">Original PDF renderer</div>
          <div className="truncate text-xs text-[var(--text-muted)]">{documentName}</div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            data-testid="original-pdf-zoom-50"
            className="h-8 rounded-[2px] border border-[var(--border-2)] px-2"
            onClick={() => commitScale(0.5)}
          >
            50%
          </button>
          <button
            data-testid="original-pdf-zoom-100"
            className="h-8 rounded-[2px] border border-[var(--border-2)] px-2"
            onClick={() => commitScale(1)}
          >
            100%
          </button>
          <button
            data-testid="original-pdf-zoom-200"
            className="h-8 rounded-[2px] border border-[var(--border-2)] px-2"
            onClick={() => commitScale(2)}
          >
            200%
          </button>
          <button
            data-testid="original-pdf-zoom-400"
            className="h-8 rounded-[2px] border border-[var(--border-2)] px-2"
            onClick={() => commitScale(4)}
          >
            400%
          </button>
          <span data-testid="original-pdf-status" className="w-28 text-[var(--text-muted)]">
            {Math.round(scale * 100)}% · {pageCount || "-"} pages
          </span>
        </div>
      </header>
      <div ref={viewportRef} className="min-h-0 flex-1 overflow-auto" data-testid="original-pdf-scrollport">
        <div
          className="mx-auto w-fit origin-top"
          style={{ transform: `scale(${scale})`, transformOrigin: "top center" }}
        >
          <PdfRenderer
            signedUrl={`/api/floor-assets/${assetId}/file?originalpdf=1`}
            activeTool="select"
            scale={1}
            onPagesLoaded={setPageCount}
            floorId={`original:${assetId}`}
            assetId={assetId}
            viewportRef={viewportRef}
            onReady={(_, event) => {
              if (event.status === "ready") {
                rendererRef.current = event.handle;
              } else if (rendererRef.current === event.handle) {
                rendererRef.current = null;
              }
            }}
          />
        </div>
      </div>
    </main>
  );
}
