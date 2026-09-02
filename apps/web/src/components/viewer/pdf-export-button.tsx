"use client";

import type { FloorRecord } from "@/lib/walkthroughs";
import { usePdfExport } from "./use-pdf-export";

export function PdfExportButton({
  walkthroughId,
  floors,
  activeFloorId,
  title,
  compact = false,
}: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
  compact?: boolean;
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
        aria-label={working ? "Exporting PDF" : "Download PDF"}
        title={working ? "Exporting PDF" : "Download PDF"}
        className={`flex h-9 items-center justify-center gap-1.5 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:cursor-progress disabled:opacity-60 ${compact ? "w-9" : "px-3"}`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V15" />
          <path d="M7 10L12 15L17 10" />
          <path d="M12 15V3" />
        </svg>
        {compact ? null : working ? "Exporting..." : "Download PDF"}
      </button>
    </div>
  );
}
