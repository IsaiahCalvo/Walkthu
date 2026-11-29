"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import { createClient } from "@/utils/supabase/client";
import { assembleFloorExportAnnotations } from "@/lib/pdf-export/assemble-floor-export";
import { fetchConfirmedFloorAnnotationSnapshot } from "@/lib/pdf-export/annotation-snapshot";
import { fetchConfirmedImportedPdfAnnotationEditSnapshot } from "@/lib/pdf-export/imported-edit-snapshot";
import {
  fetchConfirmedFloorNodeSnapshot,
  mapFloorNodesToExportAnnotations,
  mergeExportAnnotationsByPage,
} from "@/lib/pdf-export/node-snapshot";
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
import { useViewerActiveState } from "./viewer-active-state";
import { usePageOrderDisplay } from "./page-order-display";
import { isWebFeatureOn } from "@/lib/release-channel";
import { hiddenLayerIds, isOnHiddenLayer } from "@/lib/annotation-layers";
import { getLayersSnapshot } from "./layers/layers-store";
import { readDeviceExportSource } from "@/lib/device-walkthrough/export-source";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";

export type PdfExportStatus = "idle" | "working" | "success" | "error";

/** "build" makes the marked-up PDF and hands it back without saving it anywhere. */
export type PdfExportMode = "download" | "print" | "build";

export type BuiltPdf = { blob: Blob; fileName: string };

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
  const cleanTitle = title.trim();
  const cleanFloor = floor.name.trim();
  const includeFloor =
    floors.length > 1 &&
    cleanFloor.length > 0 &&
    cleanFloor.toLowerCase() !== cleanTitle.toLowerCase();
  const descriptiveName = includeFloor
    ? [cleanTitle, cleanFloor].filter(Boolean).join(" - ")
    : cleanTitle || cleanFloor;
  const baseName =
    descriptiveName ||
    asset.original_filename?.replace(/\.pdf$/i, "") ||
    "annotated";
  return {
    floorId: floor.id,
    assetId: asset.id,
    sourceAssetId: asset.source_asset_id ?? asset.id,
    storagePath: asset.storage_path,
    fileName: `${baseName} (annotated)`,
  };
}

const EXPORT_CHUNK_RETRY_DELAY_MS = 200;

async function waitForRetryDelay(signal: AbortSignal, ms: number): Promise<void> {
  if (signal.aborted) {
    throw signal.reason ?? new DOMException("PDF export canceled.", "AbortError");
  }
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new DOMException("PDF export canceled.", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function loadDownloadExportModule(signal: AbortSignal) {
  try {
    return await import("@/lib/pdf-export/download-export");
  } catch (firstError) {
    if (signal.aborted) throw firstError;
    await waitForRetryDelay(signal, EXPORT_CHUNK_RETRY_DELAY_MS);
    try {
      return await import("@/lib/pdf-export/download-export");
    } catch (retryError) {
      throw new PdfExportError(
        "Could not load the PDF exporter. Reload the page and try again.",
        { cause: retryError },
      );
    }
  }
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
  const { order: pageOrder } = usePageOrderDisplay();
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
  const ownsTarget =
    activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;
  const scopeKey = ownsTarget && target
    ? `${walkthroughId}:${target.floorId}:${target.assetId}:${target.sourceAssetId}:${target.storagePath}`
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

  const exportActiveFloor = useCallback(async (
    mode: PdfExportMode = "download",
  ): Promise<BuiltPdf | null> => {
    if (!ownsTarget || !target) return null;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const run = ++runRef.current;
    setState({ scopeKey, status: "working", error: null });
    const deviceLink: { release: (() => void) | null } = { release: null };
    let built: BuiltPdf | null = null;
    try {
      await withPdfExportDeadline(controller, async (signal) => {
        // A no-account file has no server copy: its marks and bytes come
        // from this browser's storage.
        const deviceFile = isDeviceWalkthrough(walkthroughId);
        const deviceSource = deviceFile ? await readDeviceExportSource(walkthroughId) : null;
        if (deviceFile && !deviceSource) {
          throw new PdfExportError("This file is no longer on this device.");
        }
        deviceLink.release = deviceSource?.release ?? null;
        const serverSnapshot = async () => {
          const client = createClient();
          const transport = await createPdfExportSnapshotTransport({
            client,
            signal,
          });
          const byteBudget = createPdfExportSnapshotByteBudget();
          const annotations = await fetchConfirmedFloorAnnotationSnapshot({
            transport,
            walkthroughId,
            floorId: target.floorId,
            signal,
            byteBudget,
          });
          const edits = await fetchConfirmedImportedPdfAnnotationEditSnapshot({
            transport,
            walkthroughId,
            floorId: target.floorId,
            assetId: target.assetId,
            sourceAssetId: target.sourceAssetId,
            signal,
            byteBudget,
          });
          const nodes = await fetchConfirmedFloorNodeSnapshot({
            transport,
            walkthroughId,
            floorId: target.floorId,
            signal,
            byteBudget,
          });
          return { snapshot: annotations, importedEdits: edits, nodes };
        };
        const { snapshot, importedEdits, nodes } = deviceSource
          ? { snapshot: deviceSource.annotations, importedEdits: deviceSource.importedEdits, nodes: [] }
          : await serverSnapshot();
        if (runRef.current !== run || signal.aborted) return;
        const layers = isWebFeatureOn("layers") ? getLayersSnapshot(walkthroughId).layers : null;
        const hidden = layers ? hiddenLayerIds(layers) : null;
        const strokeAnnotationsByPage = assembleFloorExportAnnotations(
          snapshot,
          target.floorId,
          layers && hidden
            ? (record) => isOnHiddenLayer(record.stroke, layers, hidden)
            : undefined,
        );
        const nodeAnnotationsByPage = mapFloorNodesToExportAnnotations(nodes, target.floorId);
        const annotationsByPage = mergeExportAnnotationsByPage(
          strokeAnnotationsByPage,
          nodeAnnotationsByPage,
        );
        assertCombinedPdfExportSnapshotBounds(annotationsByPage, importedEdits);
        const exportModule = await loadDownloadExportModule(signal);
        if (runRef.current !== run || signal.aborted) return;
        const deliver =
          mode === "print"
            ? exportModule.exportAndPrintPdf
            : mode === "build"
              ? (request: Parameters<typeof exportModule.buildAnnotatedPdfBlob>[0]) =>
                  exportModule.buildAnnotatedPdfBlob(request, fetch)
              : exportModule.exportAndDownloadPdf;
        const result = await deliver({
          sourceUrl:
            deviceSource?.sourceUrl ??
            floorAssetFileProxyUrl({
              id: target.assetId,
              storage_path: target.storagePath,
            }),
          ...(deviceSource?.sourceBytes ? { sourceBytes: deviceSource.sourceBytes } : {}),
          annotationsByPage,
          importedEdits,
          pageLayout: {
            floorId: target.floorId,
            assetId: target.assetId,
            order: pageOrder.filter(
              (page) => page.floorId === target.floorId && page.assetId === target.assetId,
            ),
          },
          fileName: target.fileName,
          signal,
        });
        built = { blob: result.blob, fileName: result.fileName };
      });
      if (runRef.current === run && !controller.signal.aborted) {
        setState({ scopeKey, status: "success", error: null });
        return built;
      }
      return null;
    } catch (caught) {
      if (caught instanceof PdfExportTimeoutError && runRef.current === run) {
        console.error("[pdf-export] Export timed out:", caught);
        setState({ scopeKey, status: "error", error: caught.message });
        return null;
      }
      if (
        controller.signal.aborted ||
        (caught instanceof DOMException && caught.name === "AbortError") ||
        runRef.current !== run
      ) {
        return null;
      }
      console.error("[pdf-export] Export failed:", caught);
      setState({
        scopeKey,
        status: "error",
        error:
          caught instanceof PdfExportError
            ? caught.message
            : "Could not export this PDF. Try again.",
      });
      return null;
    } finally {
      deviceLink.release?.();
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, [ownsTarget, pageOrder, scopeKey, target, walkthroughId]);

  return {
    status: visibleState.status,
    error: visibleState.error,
    canExport: ownsTarget && target !== null,
    exportActiveFloor,
  };
}
