"use client";

import { useEffect, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

// CRITICAL — set in the SAME module as <Document/> mount per react-pdf v10 docs.
// CRITICAL — public/-hosted path NOT bundler-resolved; sidesteps the Turbopack
// worker bug (https://github.com/wojtekmaj/react-pdf/issues/1856).
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

type Props = {
  signedUrl: string;
  scale: number;
  onPagesLoaded: (pageCount: number) => void;
};

// Plan 02-12 FIX 3 — sane default for the page-loading shimmer. US Letter
// portrait at scale=1 is 612 × 792 px in pdf.js units. The real bitmap
// replaces this once react-pdf finishes rasterizing, so any close-enough
// aspect is fine; this just avoids a 0-height collapse + content-shift.
const SHIMMER_WIDTH_PX = 612;
const SHIMMER_HEIGHT_PX = 792;

function PageShimmer({ scale }: { scale: number }) {
  return (
    <div
      data-testid="pdf-page-shimmer"
      className="animate-pulse rounded bg-[var(--bg-elev-1)]"
      style={{
        width: SHIMMER_WIDTH_PX * scale,
        height: SHIMMER_HEIGHT_PX * scale,
      }}
    />
  );
}

export function PdfRenderer({ signedUrl, scale, onPagesLoaded }: Props) {
  const [pages, setPages] = useState<number | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (pages !== null) onPagesLoaded(pages);
  }, [pages, onPagesLoaded]);

  if (error) {
    return (
      <div className="rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-3 text-[13px] text-[var(--text-primary)]">
        Couldn&rsquo;t load PDF{" · "}
        {error.message}
      </div>
    );
  }

  return (
    <div data-testid="pdf-renderer">
      <Document
        file={signedUrl}
        onLoadSuccess={(pdf) => setPages(pdf.numPages)}
        onLoadError={(e) =>
          setError(e instanceof Error ? e : new Error(String(e)))
        }
        loading={<PageShimmer scale={scale} />}
        className="flex flex-col items-center gap-6"
      >
        {pages
          ? Array.from({ length: pages }, (_, i) => (
              <div
                key={i}
                id={`pdf-page-${i}`}
                data-page-index={i}
                className="bg-white shadow-lg"
              >
                <Page
                  pageNumber={i + 1}
                  scale={scale}
                  renderTextLayer={false}
                  renderAnnotationLayer={false}
                  loading={<PageShimmer scale={scale} />}
                />
              </div>
            ))
          : null}
      </Document>
    </div>
  );
}
