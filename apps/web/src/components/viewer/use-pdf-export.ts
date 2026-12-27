"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import { createClient } from "@/utils/supabase/client";
import { withShownNumbers } from "./counter/counter-store";
import { assembleFloorExportAnnotations } from "@/lib/pdf-export/assemble-floor-export";
import { fetchConfirmedFloorAnnotationSnapshot } from "@/lib/pdf-export/annotation-snapshot";
import { fetchConfirmedImportedPdfAnnotationEditSnapshot } from "@/lib/pdf-export/imported-edit-snapshot";
import {
  fetchConfirmedFloorNodeSnapshot,
  mapFloorNodesToExportAnnotations,
  mergeExportAnnotationsByPage,
} from "@/lib/pdf-export/node-snapshot";
import { exportBaseName, type PdfExportChoice } from "@/lib/pdf-export/export-choice";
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
import { useViewerMode } from "./viewer-mode";
import { sharedLinkExportSource, sharedLinkPhotoClient, sharedPlanUrl } from "@/lib/pdf-export/shared-link-source";
import { tellExportFailed } from "./running-exports";
import { usePageOrderDisplay } from "./page-order-display";
import { isWebFeatureOn } from "@/lib/release-channel";
import { hiddenLayerIds, isOnHiddenLayer } from "@/lib/annotation-layers";
import { areFileMarksHidden } from "./layers/file-marks-hidden";
import { formValuesForExport } from "./form-fields/form-values-store";
import { getLayersSnapshot } from "./layers/layers-store";
import { sendWorkFirst } from "@/lib/send-work-first";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { readDeviceExportSource } from "@/lib/device-walkthrough/export-source";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import type { FloorExportNodeRecord } from "@/lib/pdf-export/node-snapshot";
import type { NodePhotoClient } from "@/lib/node-photo-export";
import type { RedactionBoxes } from "@/lib/pdf-export/redacted-copy";
import type { WalkNoteClient } from "@/lib/walk-note";

export type PdfExportStatus = "idle" | "working" | "success" | "error";

/**
 * "save" makes the same PDF as a download and hands it back, for a cloud folder;
 * "redact" does too, for the redaction card.
 * "build" is that for saving back over the plan's own file: no Node photos and
 * no walk note.
 * "slides" is that for PowerPoint, with no Node notes pages: it has slides of
 * its own for them.
 */
export type PdfExportMode = "download" | "print" | "save" | "build" | "slides" | "redact";

export type BuiltPdf = { blob: Blob; fileName: string };

type ActivePdfFloor = {
  floorId: string;
  assetId: string;
  sourceAssetId: string;
  storagePath: string;
  /** The plan's own name; the export adds "-annotated" (exportBaseName). */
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
    "document";
  return {
    floorId: floor.id,
    assetId: asset.id,
    sourceAssetId: asset.source_asset_id ?? asset.id,
    storagePath: asset.storage_path,
    fileName: baseName,
  };
}

type DownloadExportModule = typeof import("@/lib/pdf-export/download-export");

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

async function importDownloadExport(): Promise<DownloadExportModule> {
  return await import("@/lib/pdf-export/download-export");
}

function sameOriginModuleUrl(raw: string, baseUrl: string): string | null {
  try {
    const base = new URL(baseUrl);
    const resolved = new URL(raw, base);
    if (resolved.origin !== base.origin) return null;
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    resolved.search = "";
    resolved.hash = "";
    return resolved.href;
  } catch {
    return null;
  }
}

/**
 * Resolves the built URL for `download-export` so retries can append a fresh
 * query param. Browsers cache failed dynamic-import URLs in their module map
 * for the lifetime of the document, so importing the same bare URL again never
 * issues another network request.
 */
export function resolveDownloadExportRetryBaseUrl(
  error: unknown,
  importerSource: string,
  baseUrl: string,
): string | null {
  const specifierMatch = importerSource.match(/import\(\s*["'`]([^"'`$]+)["'`]\s*\)/);
  if (specifierMatch) {
    const specifier = specifierMatch[1];
    if (
      specifier.startsWith("./") ||
      specifier.startsWith("../") ||
      specifier.startsWith("/") ||
      /^https?:\/\//.test(specifier)
    ) {
      const resolved = sameOriginModuleUrl(specifier, baseUrl);
      if (resolved) return resolved;
    }
  }

  const message =
    error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const urlMatch = message.match(/https?:\/\/[^\s'")]+/);
  if (urlMatch) {
    const resolved = sameOriginModuleUrl(urlMatch[0], baseUrl);
    if (resolved && /download-export/i.test(resolved)) return resolved;
  }

  return null;
}

function withRetryQuery(moduleUrl: string, attempt: number): string {
  const url = new URL(moduleUrl);
  url.searchParams.set("retry", String(attempt));
  return url.href;
}

async function importModuleByUrl(url: string): Promise<DownloadExportModule> {
  return (await import(/* @vite-ignore */ url)) as DownloadExportModule;
}

function isDownloadExportModule(value: unknown): value is DownloadExportModule {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Partial<DownloadExportModule>).exportAndDownloadPdf === "function" &&
    typeof (value as Partial<DownloadExportModule>).exportAndPrintPdf === "function" &&
    typeof (value as Partial<DownloadExportModule>).buildAnnotatedPdfBlob === "function"
  );
}

type DownloadExportLoaderDeps = {
  importBase?: () => Promise<DownloadExportModule>;
  importUrl?: (url: string) => Promise<DownloadExportModule>;
  baseUrl?: string;
  retryDelayMs?: number;
};

export function createDownloadExportLoader(deps: DownloadExportLoaderDeps = {}) {
  const importBase = deps.importBase ?? importDownloadExport;
  const importUrl = deps.importUrl ?? importModuleByUrl;
  const retryDelayMs = deps.retryDelayMs ?? EXPORT_CHUNK_RETRY_DELAY_MS;
  let cached: DownloadExportModule | null = null;
  let baseFailed = false;
  let retryBaseUrl: string | null = null;
  let retryAttempt = 0;

  async function tryRetryImport(error: unknown): Promise<DownloadExportModule> {
    const baseUrl = deps.baseUrl ?? import.meta.url;
    retryBaseUrl =
      retryBaseUrl ??
      resolveDownloadExportRetryBaseUrl(
        error,
        Function.prototype.toString.call(importBase),
        baseUrl,
      );
    if (retryBaseUrl) {
      retryAttempt += 1;
      const loaded = await importUrl(withRetryQuery(retryBaseUrl, retryAttempt));
      if (isDownloadExportModule(loaded)) return loaded;
      throw new Error("Loaded module did not match the PDF exporter interface.");
    }
    return await importBase();
  }

  return async function loadDownloadExportModule(
    signal: AbortSignal,
  ): Promise<DownloadExportModule> {
    if (cached) return cached;
    try {
      const loaded = baseFailed ? await tryRetryImport(null) : await importBase();
      cached = loaded;
      return loaded;
    } catch (firstError) {
      if (signal.aborted) throw firstError;
      baseFailed = true;
      await waitForRetryDelay(signal, retryDelayMs);
      try {
        const loaded = await tryRetryImport(firstError);
        cached = loaded;
        return loaded;
      } catch (retryError) {
        if (signal.aborted) throw retryError;
        throw new PdfExportError(
          "Could not load the PDF exporter. Reload the page and try again.",
          { cause: retryError },
        );
      }
    }
  };
}

const loadDownloadExportModule = createDownloadExportLoader();

/** Puts each Node's photos on its snapshot record. Photos are a bonus: a failure leaves them out. */
async function addNodePhotos(
  client: unknown,
  walkthroughId: string,
  nodes: FloorExportNodeRecord[],
  signal: AbortSignal,
) {
  if (nodes.length === 0) return;
  try {
    const { loadNodeExportPhotos } = await import("@/lib/node-photo-export");
    const { photos, leftOut } = await loadNodeExportPhotos({
      client: client as NodePhotoClient,
      walkthroughId,
      nodeIds: nodes.map((node) => node.id),
      signal,
    });
    for (const node of nodes) {
      const list = photos.get(node.id);
      if (list?.length) node.photos = list;
      const missing = leftOut.get(node.id);
      if (missing) node.photosLeftOut = missing;
    }
  } catch (caught) {
    if (signal.aborted) throw caught;
    console.warn("[pdf-export] Node photos left out:", caught);
  }
}

export function usePdfExport({
  walkthroughId,
  floors,
  activeFloorId,
  title,
  finishWhenClosed = false,
}: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
  /** The file still arrives after the menu that asked for it has closed. */
  finishWhenClosed?: boolean;
}) {
  const activeViewer = useViewerActiveState();
  const sharedLink = useViewerMode().sharedLink;
  const { order: pageOrder } = usePageOrderDisplay();
  const [state, setState] = useState<{
    scopeKey: string | null;
    status: PdfExportStatus;
    error: string | null;
  }>({ scopeKey: null, status: "idle", error: null });
  // Why the last run failed, for a caller that awaits it and shows it itself.
  const failure = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef(0);
  const target = useMemo(
    () => resolveActivePdfFloor(floors, activeFloorId, title),
    [activeFloorId, floors, title],
  );
  const ownsViewer =
    activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;
  const scopeKey = ownsViewer && target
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
  }, [scopeKey]);

  // Closing the Share menu unmounts this. The person still waits for the
  // file, so only an export nobody waits for stops here.
  const closedRef = useRef(false);
  useEffect(() => {
    closedRef.current = false;
    return () => {
      closedRef.current = true;
      if (finishWhenClosed) return;
      runRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [finishWhenClosed]);

  const exportActiveFloor = useCallback(async (
    mode: PdfExportMode = "download",
    floorId = activeFloorId,
    /** Export PDF's dialog: marks or none, and which pages. */
    choice?: PdfExportChoice,
    redactions: readonly RedactionBoxes[] = [],
  ): Promise<BuiltPdf | null> => {
    const target = resolveActivePdfFloor(floors, floorId, title);
    if (!ownsViewer || !target) return null;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const run = ++runRef.current;
    failure.current = null;
    setState({ scopeKey, status: "working", error: null });
    const fail = (error: string) => {
      failure.current = error;
      setState({ scopeKey, status: "error", error });
      // PowerPoint ("slides") says so itself.
      if (closedRef.current && mode !== "slides") tellExportFailed(error);
    };
    const plain = choice?.marks === "plain";
    const deviceLink: { release: (() => void) | null } = { release: null };
    let built: BuiltPdf | null = null;
    let notSent = "";
    try {
      // The file is made from what the server has. This waits for uploads,
      // so it stays outside the export's own deadline.
      // A copy with no marks has nothing to wait for.
      if (!plain) notSent = await sendWorkFirst(walkthroughId);
      if (runRef.current !== run || controller.signal.aborted) return null;
      await withPdfExportDeadline(controller, async (signal) => {
        // A no-account file has no server copy: its marks and bytes come
        // from this browser's storage.
        const deviceFile = isDeviceWalkthrough(walkthroughId);
        const planOnly = mode === "build" || mode === "slides";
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
            includeNotes: mode !== "slides",
            knownCategories: window.__walkthroughPayloadRegistry?.get(walkthroughId)?.nodeTypes,
            transport,
            walkthroughId,
            floorId: target.floorId,
            signal,
            byteBudget,
          });
          // Node photos go under their notes (#844). PowerPoint gives them
          // slides of their own, so its pages leave them out.
          if (!planOnly) await addNodePhotos(client, walkthroughId, nodes, signal);
          // The walk's own note goes before the Node notes (KAL-960).
          // PowerPoint gives it a slide; saved back over the plan it is left out.
          // It is about the whole walk, so a pick of pages leaves it out too.
          const walkNote = planOnly || choice?.pages
            ? ""
            : await (await import("@/lib/walk-note")).loadWalkNote(client as unknown as WalkNoteClient, walkthroughId);
          return { snapshot: annotations, importedEdits: edits, nodes, walkNote };
        };
        const sharedSnapshot = async (shared: NonNullable<typeof sharedLink>) => {
          const source = sharedLinkExportSource(shared, target);
          if (!planOnly) await addNodePhotos(sharedLinkPhotoClient(shared), walkthroughId, source.nodes, signal);
          return {
            snapshot: source.annotations,
            importedEdits: source.importedEdits,
            nodes: source.nodes,
            walkNote: planOnly || choice?.pages ? "" : source.walkNote,
          };
        };
        const { snapshot, importedEdits, nodes, walkNote } = plain
          ? { snapshot: [], importedEdits: [], nodes: [], walkNote: "" }
          : deviceSource
          ? { snapshot: deviceSource.annotations, importedEdits: deviceSource.importedEdits, nodes: [], walkNote: "" }
          : sharedLink
          ? await sharedSnapshot(sharedLink)
          : await serverSnapshot();
        if (runRef.current !== run || signal.aborted) return;
        const layers = isWebFeatureOn("layers") ? getLayersSnapshot(walkthroughId).layers : null;
        const hidden = layers ? hiddenLayerIds(layers) : null;
        const allStrokesByPage = assembleFloorExportAnnotations(
          withShownNumbers(snapshot),
          target.floorId,
          layers && hidden
            ? (record) => isOnHiddenLayer(record.stroke, layers, hidden)
            : undefined,
        );
        // The PDF's own marks are on the default layer: hidden with it, they stay
        // out too. A save back over the plan's file keeps them, or they'd be lost.
        const noFileMarks = mode !== "redact" && mode !== "build" && layers !== null && areFileMarksHidden(layers);
        const strokeAnnotationsByPage = mode === "redact"
          ? (await import("@/lib/pdf-export/redacted-copy")).withOnlyTheseRedactions(allStrokesByPage, redactions)
          : allStrokesByPage;
        const nodeAnnotationsByPage = mapFloorNodesToExportAnnotations(nodes, target.floorId);
        const annotationsByPage = mergeExportAnnotationsByPage(
          strokeAnnotationsByPage,
          nodeAnnotationsByPage,
        );
        assertCombinedPdfExportSnapshotBounds(annotationsByPage, importedEdits);
        const formValues = await formValuesForExport(walkthroughId, target.assetId);
        const exportModule = await loadDownloadExportModule(signal);
        if (runRef.current !== run || signal.aborted) return;
        const deliver =
          mode === "print"
            ? exportModule.exportAndPrintPdf
            : mode === "save" || mode === "build" || mode === "slides" || mode === "redact"
              ? (request: Parameters<typeof exportModule.buildAnnotatedPdfBlob>[0]) =>
                  exportModule.buildAnnotatedPdfBlob(request, fetch)
              : exportModule.exportAndDownloadPdf;
        const result = await deliver({
          sourceUrl:
            deviceSource?.sourceUrl ??
            (sharedLink ? sharedPlanUrl(sharedLink, target.assetId) : null) ??
            floorAssetFileProxyUrl({
              id: target.assetId,
              storage_path: target.storagePath,
            }),
          ...(deviceSource?.sourceBytes ? { sourceBytes: deviceSource.sourceBytes } : {}),
          annotationsByPage,
          importedEdits: noFileMarks ? [] : importedEdits,
          pageLayout: {
            floorId: target.floorId,
            assetId: target.assetId,
            order: pageOrder.filter(
              (page) => page.floorId === target.floorId && page.assetId === target.assetId,
            ),
            ...(choice?.pages ? { pages: choice.pages } : {}),
            ...(plain ? { plain } : {}),
            ...(noFileMarks ? { noFileMarks } : {}),
          },
          ...(walkNote ? { walkNote } : {}),
          ...(formValues.length ? { formValues } : {}),
          fileName: exportBaseName(target.fileName, choice),
          signal,
        });
        built = { blob: result.blob, fileName: result.fileName };
      });
      if (runRef.current === run && !controller.signal.aborted) {
        setState({ scopeKey, status: "success", error: null });
        // PowerPoint ("slides") says so itself, once for all its plans.
        if (notSent && mode !== "slides") showToast(notSent, "warn");
        return built;
      }
      return null;
    } catch (caught) {
      if (caught instanceof PdfExportTimeoutError && mode !== "redact" && runRef.current === run) {
        console.error("[pdf-export] Export timed out:", caught);
        fail(caught.message);
        return null;
      }
      if (
        (controller.signal.aborted && !(caught instanceof PdfExportTimeoutError)) ||
        (caught instanceof DOMException && caught.name === "AbortError") ||
        runRef.current !== run
      ) {
        return null;
      }
      // The redaction card shows its own failure.
      if (mode === "redact") throw caught;
      console.error("[pdf-export] Export failed:", caught);
      fail(
        caught instanceof PdfExportError
          ? caught.message
          : "Could not export this PDF. Try again.",
      );
      return null;
    } finally {
      deviceLink.release?.();
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, [activeFloorId, floors, ownsViewer, pageOrder, scopeKey, sharedLink, title, walkthroughId]);

  return {
    status: visibleState.status,
    error: visibleState.error,
    canExport: ownsViewer && target !== null,
    scopeKey,
    exportActiveFloor,
    lastFailure: useCallback(() => failure.current, []),
  };
}
