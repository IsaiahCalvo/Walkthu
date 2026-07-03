"use client";

// Owner-only "Download annotated PDF" button for the viewer top bar. Bakes the
// active floor's annotations into a real native-annotation PDF and downloads
// it, showing working/failure state inline. Not rendered in readonly share
// sessions (owner-only export — see use-pdf-export.ts).

import type { AnnotationRecord, FloorRecord } from "@/lib/walkthroughs";
import { usePdfExport } from "./use-pdf-export";

type Props = {
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  annotationsByPage: Record<string, AnnotationRecord[]>;
  title: string;
};

export function PdfExportButton({
  floors,
  activeFloorId,
  annotationsByPage,
  title,
}: Props) {
  const { status, error, canExport, exportActiveFloor } = usePdfExport({
    floors,
    activeFloorId,
    annotationsByPage,
    title,
  });

  // No PDF on the active floor → nothing to export; hide the control entirely
  // rather than showing a dead button.
  if (!canExport) return null;

  const working = status === "working";

  return (
    <div className="flex items-center gap-2">
      {status === "error" && error ? (
        <span
          data-testid="pdf-export-error"
          className="max-w-[220px] truncate text-[12px] text-[var(--destructive)]"
          title={error}
          role="alert"
        >
          {error}
        </span>
      ) : null}
      <button
        type="button"
        data-testid="pdf-export-button"
        onClick={() => {
          void exportActiveFloor();
        }}
        disabled={working}
        aria-busy={working}
        className="flex items-center gap-1.5 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:cursor-progress disabled:opacity-60"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-3.5 w-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <path d="M7 10l5 5 5-5" />
          <path d="M12 15V3" />
        </svg>
        {working ? "Exporting…" : "Download PDF"}
      </button>
    </div>
  );
}
