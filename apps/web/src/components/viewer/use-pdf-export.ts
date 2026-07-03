"use client";

// Owner-only "Download annotated PDF" driver. Given the active floor's PDF
// asset and the viewer's stored annotations, it fetches the source bytes via
// the existing floor-asset proxy, bakes annotations into real native PDF
// objects (../../lib/pdf-export), and triggers a browser download — with
// idle/working/error status the button surfaces.
//
// Export is owner-only: the hook never runs in readonly share sessions (the
// button that calls it is not rendered there). See item spec §4.

import { useCallback, useMemo, useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { floorAssetFileProxyUrl } from "@/lib/walkthrough-read-model/floor-asset-proxy-url";
import {
  assembleFloorExportAnnotations,
  floorHasExportableAnnotations,
} from "@/lib/pdf-export/assemble-floor-export";
import { exportAndDownloadPdf } from "@/lib/pdf-export/download-export";

export type PdfExportStatus = "idle" | "working" | "success" | "error";

export type PdfExportState = {
  status: PdfExportStatus;
  error: string | null;
  /** True when the active floor is a PDF (export is meaningful). */
  canExport: boolean;
  /** True when there is at least one annotation to bake for this floor. */
  hasAnnotations: boolean;
  exportActiveFloor: () => Promise<void>;
};

type ActivePdfFloor = {
  floorId: string;
  asset: { id: string; storage_path: string };
  fileName: string;
};

/** Resolve the active floor's PDF asset (or null if it isn't a PDF). */
function resolveActivePdfFloor(
  floors: ReadonlyArray<FloorRecord>,
  activeFloorId: string | null,
  title: string,
): ActivePdfFloor | null {
  const floor =
    floors.find((f) => f.id === activeFloorId) ?? floors[0] ?? null;
  if (!floor) return null;
  const asset =
    floor.floor_assets.find((a) => a.id === floor.active_asset_id) ??
    floor.floor_assets.find((a) => a.format === "pdf") ??
    null;
  if (!asset || asset.format !== "pdf") return null;
  const baseName =
    asset.original_filename?.replace(/\.pdf$/i, "") ||
    `${title} — ${floor.name}` ||
    "annotated";
  return {
    floorId: floor.id,
    asset: { id: asset.id, storage_path: asset.storage_path },
    fileName: `${baseName} (annotated)`,
  };
}

export function usePdfExport({
  floors,
  activeFloorId,
  annotationsByPage,
  title,
}: {
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  annotationsByPage: Record<string, AnnotationRecord[]>;
  title: string;
}): PdfExportState {
  const [status, setStatus] = useState<PdfExportStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const target = useMemo(
    () => resolveActivePdfFloor(floors, activeFloorId, title),
    [floors, activeFloorId, title],
  );

  const hasAnnotations = useMemo(() => {
    if (!target) return false;
    return floorHasExportableAnnotations(annotationsByPage, target.floorId);
  }, [annotationsByPage, target]);

  const exportActiveFloor = useCallback(async () => {
    if (!target) {
      setStatus("error");
      setError("This floor has no PDF to export.");
      return;
    }
    setStatus("working");
    setError(null);
    try {
      const byPage = assembleFloorExportAnnotations(
        annotationsByPage,
        target.floorId,
      );
      await exportAndDownloadPdf({
        sourceUrl: floorAssetFileProxyUrl(target.asset),
        annotationsByPage: byPage,
        fileName: target.fileName,
      });
      setStatus("success");
    } catch (err) {
      setStatus("error");
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while exporting.",
      );
    }
  }, [annotationsByPage, target]);

  return {
    status,
    error,
    canExport: target !== null,
    hasAnnotations,
    exportActiveFloor,
  };
}
