"use client";

import { useEffect, useRef } from "react";
import { onWalkExportAsked, takeWalkExportAsk } from "@/lib/walk-export-request";
import type { FloorRecord } from "@/lib/walkthroughs";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { usePdfExport } from "./use-pdf-export";

/**
 * "Download" on a document's tab saves the marked-up PDF at once, as Survey's
 * does, and says so in a toast. Draws nothing: the tab strip has no viewer, so
 * the document's own viewer does the work once it is up.
 */
export function TabDownload({
  walkthroughId,
  title,
  floors,
  activeFloorId,
}: {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
}) {
  const { canExport, exportActiveFloor, status, error } = usePdfExport({ walkthroughId, floors, activeFloorId, title });
  const exportRef = useRef(exportActiveFloor);
  useEffect(() => {
    exportRef.current = exportActiveFloor;
  });
  useEffect(() => {
    if (!canExport) return undefined;
    const run = () => {
      if (!takeWalkExportAsk(walkthroughId)) return;
      void exportRef.current("download").then((built) => {
        if (built) showToast(`Downloaded ${built.fileName}`, "success");
      });
    };
    run();
    return onWalkExportAsked(run);
  }, [canExport, walkthroughId]);
  useEffect(() => {
    if (status === "error" && error) showToast(error, "error");
  }, [status, error]);
  return null;
}
