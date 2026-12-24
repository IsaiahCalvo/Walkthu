"use client";

import { useEffect, useRef } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import { isExportRunning, startRunningExport, useIsExportRunning } from "./running-exports";
import { usePdfExport } from "./use-pdf-export";

export function PdfExportButton({
  walkthroughId,
  floors,
  activeFloorId,
  title,
  compact = false,
  mode = "download",
  inMenu = false,
  onDone,
  startNow = false,
}: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
  compact?: boolean;
  /** Print opens the print dialog with the same marked-up PDF. */
  mode?: "download" | "print";
  /** A row in the Share or download menu, styled like its other items. */
  inMenu?: boolean;
  /** Called once the file is downloaded or sent to print (a menu closes). A
   * failure keeps the menu open so its message shows. */
  onDone?: () => void;
  /** Runs as soon as it is drawn, as if pressed (Ctrl+P opens the menu so). */
  startNow?: boolean;
}) {
  const { status, error, canExport, exportActiveFloor, scopeKey } = usePdfExport({
    walkthroughId,
    floors,
    activeFloorId,
    title,
    finishWhenClosed: true,
  });
  const runningKey = `${mode}:${scopeKey}`;
  const running = useIsExportRunning(runningKey);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const run = () => {
    // Closed and opened again, the menu finds this file still on its way.
    if (isExportRunning(runningKey)) return;
    const over = startRunningExport(runningKey);
    void exportActiveFloor(mode).then((built) => {
      if (built && mounted.current) onDone?.();
    }).finally(over);
  };
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });
  useEffect(() => {
    if (startNow && canExport) runRef.current();
  }, [startNow, canExport]);
  if (!canExport) return null;
  const working = status === "working" || running;
  const printing = mode === "print";
  const label = printing
    ? working ? "Preparing to print" : "Print"
    : working ? "Exporting PDF" : "Download PDF";

  return (
    <div className={inMenu ? "flex flex-col-reverse" : "flex items-center gap-2"}>
      {status === "error" && error ? (
        <span
          data-testid="pdf-export-error"
          className={`text-[12px] leading-snug text-[var(--danger-text)] ${inMenu ? "px-2 pb-1 whitespace-normal break-words" : "max-w-[220px] truncate"}`}
          title={error}
          role="alert"
        >
          {error}
        </span>
      ) : null}
      <button
        type="button"
        role={inMenu ? "menuitem" : undefined}
        data-testid={printing ? "pdf-print-button" : "pdf-export-button"}
        onClick={run}
        disabled={working}
        aria-busy={working}
        aria-label={label}
        title={label}
        className={
          inMenu
            ? "menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)] disabled:cursor-progress disabled:opacity-60"
            : `flex h-9 items-center justify-center gap-1.5 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] text-[13px] font-medium text-[var(--text-secondary)] enabled:hover:bg-[var(--bg-elev-2)] disabled:cursor-progress disabled:opacity-60 ${compact ? "w-9" : "px-3"}`
        }
      >
        {printing ? (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9V3H18V9" />
            <path d="M6 18H4C3.44772 18 3 17.5523 3 17V11C3 10.4477 3.44772 10 4 10H20C20.5523 10 21 10.4477 21 11V17C21 17.5523 20.5523 18 20 18H18" />
            <path d="M6 14H18V21H6V14Z" />
          </svg>
        ) : (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V15" />
            <path d="M7 10L12 15L17 10" />
            <path d="M12 15V3" />
          </svg>
        )}
        {compact
          ? null
          : working
            ? printing ? "Preparing..." : "Exporting..."
            : printing ? "Print" : "Download PDF"}
      </button>
    </div>
  );
}
