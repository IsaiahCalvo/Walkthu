"use client";

import { useEffect, useRef } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import { isExportRunning, startRunningExport, useIsExportRunning } from "./running-exports";
import { PrintRowIcon, SHARE_MENU_ROW, ShareRowWords } from "./share-menu-icons";
import { usePdfExport } from "./use-pdf-export";

/** Print…: the browser's print window on the marked-up PDF, not on the app round it. */
export function PdfPrintItem({ walkthroughId, floors, activeFloorId, title, onDone, startNow = false }: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
  /** Called once the file is sent to print (the menu closes). A failure keeps
   * the menu open so its message shows. */
  onDone?: () => void;
  /** Runs as soon as it is drawn, as if pressed (Ctrl+P opens the menu so). */
  startNow?: boolean;
}) {
  const { status, error, canExport, exportWalk, scopeKey } = usePdfExport({
    walkthroughId, floors, activeFloorId, title, finishWhenClosed: true,
  });
  const runningKey = `print:${scopeKey}`;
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
    void exportWalk("print").then((built) => {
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

  return (
    <>
      <button
        type="button"
        role="menuitem"
        data-testid="pdf-print-button"
        onClick={run}
        disabled={working}
        aria-busy={working}
        className={SHARE_MENU_ROW}
      >
        <PrintRowIcon />
        <ShareRowWords words={working ? "Preparing to print…" : "Print…"} short={working ? "Preparing…" : "Print"} />
      </button>
      {status === "error" && error ? (
        <p data-testid="pdf-export-error" role="alert" className="whitespace-normal break-words px-2.5 pb-1 text-xs text-[var(--danger-text)]">
          {error}
        </p>
      ) : null}
    </>
  );
}
