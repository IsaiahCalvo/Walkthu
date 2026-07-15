"use client";

import type { FloorRecord } from "@/lib/walkthroughs";
import { usePdfExport } from "./use-pdf-export";

export function PdfExportButton({
  walkthroughId,
  floors,
  activeFloorId,
  title,
}: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
}) {
  const { status, error, canExport, exportActiveFloor } = usePdfExport({
    walkthroughId,
    floors,
    activeFloorId,
    title,
  });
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
        onClick={() => void exportActiveFloor()}
        disabled={working}
        aria-busy={working}
        className="flex items-center gap-1.5 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:cursor-progress disabled:opacity-60"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <path d="m7 10 5 5 5-5" />
          <path d="M12 15V3" />
        </svg>
        {working ? "Exporting..." : "Download PDF"}
      </button>
    </div>
  );
}
