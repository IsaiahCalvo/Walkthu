"use client";

import {refreshViewerHistory} from "./viewer-session-history";
import {projectDrawingHistory} from "@/lib/drawing-history";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import { createClient } from "@/utils/supabase/client";
import { assembleFloorExportAnnotations } from "@/lib/pdf-export/assemble-floor-export";
import { fetchConfirmedFloorAnnotationSnapshot } from "@/lib/pdf-export/annotation-snapshot";
import { fetchConfirmedImportedPdfAnnotationEditSnapshot } from "@/lib/pdf-export/imported-edit-snapshot";
import { withPdfExportDeadline } from "@/lib/pdf-export/deadline";
import {
  assertCombinedPdfExportSnapshotBounds,
  createPdfExportSnapshotByteBudget,
} from "@/lib/pdf-export/snapshot-budget";
import { createPdfExportSnapshotTransport } from "@/lib/pdf-export/snapshot-stream";
import {
  PdfExportError,
  PdfExportTimeoutError,
} from "@/lib/pdf-export/errors";
import { floorAssetFileProxyUrl } from "@/lib/walkthrough-read-model/floor-asset-proxy-url";
import { floorPageOrder, floorPageLayout } from "@/lib/page-order";
import { usePageOrderForExport } from "./page-order-display";
import { useViewerActiveState } from "./viewer-active-state";

export type PdfExportStatus = "idle" | "working" | "success" | "error";

type ActivePdfFloor = {
  floorId: string;
  assetId: string;
  sourceAssetId: string;
  storagePath: string;
  fileName: string;
};

export function resolveActivePdfFloor(
  floors: ReadonlyArray<FloorRecord>,
  activeFloorId: string | null,
  title: string,
): ActivePdfFloor | null {
  if (!activeFloorId) return null;
  const floor = floors.find((candidate) => candidate.id === activeFloorId);
  if (!floor?.active_asset_id) return null;
  const asset = floor.floor_assets.find(
    (candidate) => candidate.id === floor.active_asset_id,
  );
  if (!asset || asset.format !== "pdf") return null;
  const descriptiveName = [title.trim(), floor.name.trim()]
    .filter(Boolean)
    .join(" - ");
  const baseName =
    asset.original_filename?.replace(/\.pdf$/i, "") ||
    descriptiveName ||
    "annotated";
  return {
    floorId: floor.id,
    assetId: asset.id,
    sourceAssetId: asset.source_asset_id ?? asset.id,
    storagePath: asset.storage_path,
    fileName: `${baseName} (annotated)`,
  };
}

export function usePdfExport({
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
  const activeViewer = useViewerActiveState();
  const pageOrderState = usePageOrderForExport();
  const [state, setState] = useState<{
    scopeKey: string | null;
    status: PdfExportStatus;
    error: string | null;
  }>({ scopeKey: null, status: "idle", error: null });
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef(0);
  const target = useMemo(
    () => resolveActivePdfFloor(floors, activeFloorId, title),
    [activeFloorId, floors, title],
  );
  const pageOrder = useMemo(() => target ? floorPageOrder(pageOrderState.order, target.floorId, target.assetId) : [], [pageOrderState.order, target]);
  const pageLayout = useMemo(() => target ? floorPageLayout(pageOrderState.order,target.floorId,target.assetId) : [],[pageOrderState.order,target]);
  const ownsTarget =
    activeViewer.isActive && activeViewer.walkthroughId === walkthroughId && !pageOrderState.pending;
  const scopeKey = ownsTarget && target
    ? `${walkthroughId}:${target.floorId}:${target.assetId}:${target.sourceAssetId}:${target.storagePath}${pageOrder.length ? `:${pageOrder.join(",")}` : ""}${pageLayout.length?`:${JSON.stringify(pageLayout)}`:""}`
    : null;
  const visibleState =
    state.scopeKey === scopeKey
      ? state
      : { scopeKey, status: "idle" as const, error: null };

  useEffect(() => {
    runRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    return () => {
      runRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [scopeKey]);

  const exportActiveFloor = useCallback(async (format:"pdf"|"xfdf"|"review"|"print"="pdf") => {
    if (!ownsTarget || !target) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const run = ++runRef.current;
    setState({ scopeKey, status: "working", error: null });
    try {
      await withPdfExportDeadline(controller, async (signal) => {
        const client = createClient();
        const transport = await createPdfExportSnapshotTransport({
          client,
          signal,
        });
        const byteBudget = createPdfExportSnapshotByteBudget();
        const snapshot = await fetchConfirmedFloorAnnotationSnapshot({
          transport,
          walkthroughId,
          floorId: target.floorId,
          signal,
          byteBudget,
        });
        const importedEdits =
          await fetchConfirmedImportedPdfAnnotationEditSnapshot({
            transport,
            walkthroughId,
            floorId: target.floorId,
            assetId: target.assetId,
            sourceAssetId: target.sourceAssetId,
            signal,
            byteBudget,
          });
        if (runRef.current !== run || signal.aborted) return;
        const annotationsByPage = assembleFloorExportAnnotations(
          snapshot,
          target.floorId,
        );
        assertCombinedPdfExportSnapshotBounds(annotationsByPage, importedEdits);
        const { exportAndDownloadPdf } = await import(
          "@/lib/pdf-export/download-export"
        );
        if (runRef.current !== run || signal.aborted) return;
        const history=format==="review"?await refreshViewerHistory(walkthroughId):null;
        if(runRef.current!==run||signal.aborted)return;
        await exportAndDownloadPdf({
          ...(format!=="pdf"?{format}:{}),
          ...(format==="review"?{historyRows:history?.ok?projectDrawingHistory(history.rows,target.floorId,target.assetId):[],historyAvailable:Boolean(history?.ok&&!history.truncated)}:{}),
          sourceUrl: floorAssetFileProxyUrl({
            id: target.assetId,
            storage_path: target.storagePath,
          }),
          annotationsByPage,
          documentIdentity:{floorId:target.floorId,assetId:target.assetId},
          importedEdits,
          fileName: target.fileName,
          ...(pageOrder.length ? { pageOrder } : {}),
          ...(pageLayout.length ? {pageLayout} : {}),
          signal,
        });
      });
      if (runRef.current === run && !controller.signal.aborted) {
        setState({ scopeKey, status: "success", error: null });
      }
    } catch (caught) {
      if (caught instanceof PdfExportTimeoutError && runRef.current === run) {
        setState({ scopeKey, status: "error", error: caught.message });
        return;
      }
      if (
        controller.signal.aborted ||
        (caught instanceof DOMException && caught.name === "AbortError") ||
        runRef.current !== run
      ) {
        return;
      }
      setState({
        scopeKey,
        status: "error",
        error:
          caught instanceof PdfExportError
            ? caught.message
            : "Could not export this PDF. Try again.",
      });
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, [ownsTarget, pageOrder, pageLayout, scopeKey, target, walkthroughId]);

  return {
    status: visibleState.status,
    error: visibleState.error,
    canExport: ownsTarget && target !== null,
    exportActiveFloor,
  };
}
