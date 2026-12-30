"use client";

import { fetchFile } from "@/lib/fetch-file";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import { createClient } from "@/utils/supabase/client";
import { mapPeopleRows, personLabel } from "@/lib/annotation-comments";
import { markMade, type MakerNames } from "@/lib/pdf-export/mark-made";
import { withShownNumbers } from "./counter/counter-store";
import { markupKindLabel } from "./markups/markups-model";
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
  planFileRefused,
} from "@/lib/pdf-export/errors";
import { pdfPasswordFor } from "@/lib/pdf-passwords";
import { floorAssetFileProxyUrl } from "@/lib/walkthrough-read-model/floor-asset-proxy-url";
import { useViewerActiveState } from "./viewer-active-state";
import { useViewerMode } from "./viewer-mode";
import { photoClientOf, sharedLinkExportSource, sharedLinkPhotoClient, sharedPlanUrl } from "@/lib/pdf-export/shared-link-source";
import { tellExportFailed } from "./running-exports";
import { usePageOrderDisplay } from "./page-order-display";
import { whenExportPagesReady } from "./export-pages";
import { exportParts, exportPlans, resolveExportPlan, walkExportName, type ExportPart } from "./export-plans";
import { isWebFeatureOn } from "@/lib/release-channel";
import { hiddenLayerIds, isOnHiddenLayer } from "@/lib/annotation-layers";
import { areFileMarksHidden } from "./layers/file-marks-hidden";
import { formValuesForExport } from "./form-fields/form-values-store";
import { getLayersSnapshot } from "./layers/layers-store";
import type { DeviceWalk } from "@/lib/desktop/walk-on-device";
import { sendWorkFirst } from "@/lib/send-work-first";
import { serverReached } from "@/lib/server-watch";
import { fromServerOrDevice } from "@/lib/walk-file-source";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { readDeviceExportSource } from "@/lib/device-walkthrough/export-source";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import type { PlanPart } from "@/lib/pdf-export/join-plans";
import type { FloorExportNodeRecord } from "@/lib/pdf-export/node-snapshot";
import type { NodePhotoClient } from "@/lib/node-photo-export";
import type { RedactionBoxes } from "@/lib/pdf-export/redacted-copy";
import type { WalkNoteClient } from "@/lib/walk-note";
import { unplannedFailureWords } from "@/lib/unplanned-failure-words";

export type PdfExportStatus = "idle" | "working" | "success" | "error";

/** The whole walk in one PDF: every plan's pages, in the order the walk shows them. */
export type WalkExportMode = "download" | "print" | "save";

/**
 * "save" makes the same PDF as a download and hands it back, for a cloud folder.
 * The rest are one plan by itself.
 * "redact" is the redaction card's.
 * "build" is that for saving back over the plan's own file: no Node photos and
 * no walk note.
 * "slides" is that for PowerPoint, with no Node notes pages: it has slides of
 * its own for them.
 */
export type PdfExportMode = WalkExportMode | "build" | "slides" | "redact";

export type BuiltPdf = { blob: Blob; fileName: string };

type ExportJob = {
  plan: NonNullable<ReturnType<typeof resolveExportPlan>>;
  /** Its share of the walk's file; none when the plan goes out by itself. */
  part?: ExportPart;
};

type DownloadExportModule = typeof import("@/lib/pdf-export/download-export");
type ExportPdfRequest = Parameters<DownloadExportModule["buildAnnotatedPdfBlob"]>[0];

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

/** The names of the people on the walk, for the marks they made. A file without them is still right. */
async function loadMakerNames(client: ReturnType<typeof createClient>, walkthroughId: string): Promise<MakerNames> {
  try {
    const { data } = await client.rpc("annotation_comment_people", { p_walkthrough_id: walkthroughId });
    return new Map(mapPeopleRows(data).map((person) => [person.id, personLabel(person)]));
  } catch {
    return new Map();
  }
}

/** A picture plan's own page, ready for its marks. */
async function readPicturePlan(url: string, format: string, signal: AbortSignal): Promise<Uint8Array> {
  const response = await fetchFile(url, { signal });
  if (!response.ok) throw new PdfExportError(planFileRefused(response.status));
  const { picturePlanPdf } = await import("@/lib/pdf-export/picture-plan");
  return picturePlanPdf(new Uint8Array(await response.arrayBuffer()), format);
}

export function usePdfExport({
  walkthroughId,
  floors,
  activeFloorId,
  title,
  finishWhenClosed = false,
  onePlan = false,
}: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
  /** The file still arrives after the menu that asked for it has closed. */
  finishWhenClosed?: boolean;
  /** Only the plan on screen counts, and moving to another one stops the run. */
  onePlan?: boolean;
}) {
  const activeViewer = useViewerActiveState();
  const sharedLink = useViewerMode().sharedLink;
  const { order: pageOrder } = usePageOrderDisplay();
  const [state, setState] = useState<{
    scopeKey: string | null;
    status: PdfExportStatus;
    error: string | null;
    /** How many of the walk's plans are in, while a file of several is made. */
    done?: number;
    of?: number;
  }>({ scopeKey: null, status: "idle", error: null });
  // Why the last run failed, for a caller that awaits it and shows it itself.
  const failure = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef(0);
  const ownsViewer =
    activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;
  // The files this can export. While they stay the same, so does a run.
  const files = useMemo(() => {
    const plans = onePlan
      ? [resolveExportPlan(floors, activeFloorId, title)].filter((plan) => plan?.format === "pdf")
      : exportPlans(floors, title);
    return plans.map((plan) => `${plan!.floorId}:${plan!.assetId}:${plan!.sourceAssetId}:${plan!.storagePath}`).join("|");
  }, [activeFloorId, floors, onePlan, title]);
  const scopeKey = ownsViewer && files ? `${walkthroughId}:${files}` : null;
  const visibleState =
    state.scopeKey === scopeKey
      ? state
      : { scopeKey, status: "idle" as const, error: null, done: undefined, of: undefined };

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

  const run = useCallback(async (
    mode: PdfExportMode,
    /** The plans to write, first page first. */
    jobsOf: (signal: AbortSignal) => ExportJob[] | Promise<ExportJob[]>,
    fileName: string,
    /** Export PDF's dialog: marks or none, and which pages. */
    choice?: PdfExportChoice,
    redactions: readonly RedactionBoxes[] = [],
    walkPages?: { current: Record<string, number> },
  ): Promise<BuiltPdf | null> => {
    if (!ownsViewer) return null;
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
    // The plan being written, for a failure to name.
    let at: ExportJob | null = null;
    let several = false;
    let makerNames: Promise<MakerNames> | null = null;
    // Anything of the person's on any of the plans, for the file's name.
    let marked = redactions.length > 0;
    // Set once the server can't be reached: the rest comes from this device too.
    let device: DeviceWalk | null = null;

    /** Which of the walk's plans it was, when there are several. */
    const named = (error: string) =>
      several && at ? `${floors.find((floor) => floor.id === at!.plan.floorId)?.name.trim() || "One plan"}: ${error}` : error;

    /** One plan's file, its marks and its pages, ready to be written. */
    const requestFor = async ({ plan: target, part }: ExportJob, first: boolean, signal: AbortSignal): Promise<ExportPdfRequest | null> => {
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
        const walkNote = !first || planOnly || choice?.pages
          ? ""
          : await (await import("@/lib/walk-note")).loadWalkNote(client as unknown as WalkNoteClient, walkthroughId);
        const names = await (makerNames ??= loadMakerNames(client, walkthroughId));
        return { snapshot: annotations, importedEdits: edits, nodes, walkNote, names };
      };
      const deviceSnapshot = async (kept: DeviceWalk) => {
        device = kept;
        const source = sharedLinkExportSource(kept.walk, target);
        if (!planOnly) {
          await addNodePhotos(photoClientOf(Object.values(kept.walk.nodeMedia).flat(), kept.file), walkthroughId, source.nodes, signal);
        }
        return {
          snapshot: source.annotations,
          importedEdits: source.importedEdits,
          nodes: mode === "slides" ? source.nodes.map((node) => ({ ...node, note: undefined })) : source.nodes,
          walkNote: !first || planOnly || choice?.pages ? "" : source.walkNote,
          names: undefined,
        };
      };
      const sharedSnapshot = async (shared: NonNullable<typeof sharedLink>) => {
        const source = sharedLinkExportSource(shared, target);
        if (!planOnly) await addNodePhotos(sharedLinkPhotoClient(shared), walkthroughId, source.nodes, signal);
        return {
          snapshot: source.annotations,
          importedEdits: source.importedEdits,
          nodes: mode === "slides" ? source.nodes.map((node) => ({ ...node, note: undefined })) : source.nodes,
          walkNote: !first || planOnly || choice?.pages ? "" : source.walkNote,
          names: undefined,
        };
      };
      const { snapshot, importedEdits, nodes, walkNote, names } = plain
        ? { snapshot: [], importedEdits: [], nodes: [], walkNote: "", names: undefined }
        : deviceSource
        ? { snapshot: deviceSource.annotations, importedEdits: deviceSource.importedEdits, nodes: [], walkNote: "", names: undefined }
        : sharedLink
        ? await sharedSnapshot(sharedLink)
        : device
        ? await deviceSnapshot(device)
        : await fromServerOrDevice<Awaited<ReturnType<typeof serverSnapshot | typeof deviceSnapshot>>>(walkthroughId, serverSnapshot, deviceSnapshot);
      if (runRef.current !== run || signal.aborted) return null;
      const layers = isWebFeatureOn("layers") ? getLayersSnapshot(walkthroughId).layers : null;
      const hidden = layers ? hiddenLayerIds(layers) : null;
      const allStrokesByPage = assembleFloorExportAnnotations(
        withShownNumbers(snapshot),
        target.floorId,
        layers && hidden
          ? (record) => isOnHiddenLayer(record.stroke, layers, hidden)
          : undefined,
        (record) => markMade(markupKindLabel(record), record, names),
      );
      // The PDF's own marks are on the default layer: hidden with it, they stay
      // out too. A save back over the plan's file keeps them, or they'd be lost.
      const noFileMarks = mode !== "redact" && mode !== "build" && layers !== null && areFileMarksHidden(layers);
      const strokeAnnotationsByPage = mode === "redact"
        ? (await import("@/lib/pdf-export/redacted-copy")).withOnlyTheseRedactions(allStrokesByPage, redactions)
        : allStrokesByPage;
      if (nodes.some((node) => node.look?.picture)) {
        await (await import("@/lib/pdf-export/node-look")).loadNodePictures(nodes, signal);
      }
      const nodeAnnotationsByPage = mapFloorNodesToExportAnnotations(nodes, target.floorId, names);
      const annotationsByPage = mergeExportAnnotationsByPage(
        strokeAnnotationsByPage,
        nodeAnnotationsByPage,
      );
      assertCombinedPdfExportSnapshotBounds(annotationsByPage, importedEdits);
      const formValues = await formValuesForExport(walkthroughId, target.assetId);
      if (runRef.current !== run || signal.aborted) return null;
      // An answer in a form field is part of the form, not a mark (as Survey).
      marked ||= Object.keys(annotationsByPage).length > 0 || importedEdits.length > 0 || Boolean(walkNote);
      const sourceUrl =
        deviceSource?.sourceUrl ??
        (sharedLink ? sharedPlanUrl(sharedLink, target.assetId) : null) ??
        floorAssetFileProxyUrl({
          id: target.assetId,
          storage_path: target.storagePath,
        });
      const sourceBytes = deviceSource?.sourceBytes ??
        (await planOnDevice(target)) ??
        (target.format === "pdf" ? null : await readPicturePlan(sourceUrl, target.format, signal));
      return {
        sourceUrl,
        ...(sourceBytes ? { sourceBytes } : {}),
        password: pdfPasswordFor(target.assetId),
        annotationsByPage,
        importedEdits: noFileMarks ? [] : importedEdits,
        pageLayout: {
          floorId: target.floorId,
          assetId: target.assetId,
          order: pageOrder.filter(
            (page) => page.floorId === target.floorId && page.assetId === target.assetId,
          ),
          ...(part?.pages ? { pages: part.pages } : {}),
          ...(part ? { numbers: part.numbers, walkPages: walkPages?.current } : {}),
          ...(plain ? { plain } : {}),
          ...(noFileMarks ? { noFileMarks } : {}),
        },
        ...(walkNote ? { walkNote } : {}),
        ...(formValues.length ? { formValues } : {}),
        fileName: exportBaseName(fileName, choice, !marked),
        signal,
      };
    };

    /** The plan's own file from this device, when the server isn't there to give it. */
    const planOnDevice = async (target: ExportJob["plan"]): Promise<Uint8Array | null> => {
      if (sharedLink || isDeviceWalkthrough(walkthroughId)) return null;
      // A copy with no marks hasn't asked the server for anything yet.
      if (!device && !serverReached()) device = await import("@/lib/desktop/walk-on-device").then(({ walkOnDevice }) => walkOnDevice(walkthroughId));
      const file = await device?.file(target.storagePath);
      if (!file) return null;
      const bytes = new Uint8Array(await file.arrayBuffer());
      return target.format === "pdf" ? bytes : (await import("@/lib/pdf-export/picture-plan")).picturePlanPdf(bytes, target.format);
    };

    try {
      // The file is made from what the server has. This waits for uploads,
      // so it stays outside the export's own deadline.
      // A copy with no marks has nothing to wait for.
      if (!plain) notSent = await sendWorkFirst(walkthroughId);
      if (runRef.current !== run || controller.signal.aborted) return null;
      const jobs = await jobsOf(controller.signal);
      if (runRef.current !== run || controller.signal.aborted) return null;
      if (!jobs.length) throw new PdfExportError("Every page of this file is deleted, so there is nothing to export.");
      several = jobs.length > 1;
      if (!several) {
        at = jobs[0]!;
        await withPdfExportDeadline(controller, async (signal) => {
          const request = await requestFor(jobs[0]!, true, signal);
          if (!request) return;
          const exportModule = await loadDownloadExportModule(signal);
          if (runRef.current !== run || signal.aborted) return;
          const result = mode === "print"
            ? await exportModule.exportAndPrintPdf(request)
            : mode === "download"
              ? await exportModule.exportAndDownloadPdf(request)
              : await exportModule.buildAnnotatedPdfBlob(request, fetch);
          built = { blob: result.blob, fileName: result.fileName };
        });
      } else {
        // One plan after another, each with its own time to finish, then all
        // of them in one file.
        const parts: PlanPart[] = [];
        for (const job of jobs) {
          at = job;
          setState({ scopeKey, status: "working", error: null, done: parts.length, of: jobs.length });
          const bytes = await withPdfExportDeadline(controller, async (signal) => {
            const request = await requestFor(job, parts.length === 0, signal);
            if (!request) return null;
            const exportModule = await loadDownloadExportModule(signal);
            const result = await exportModule.buildAnnotatedPdfBlob(request, fetch);
            return new Uint8Array(await result.blob.arrayBuffer());
          });
          if (!bytes || runRef.current !== run) return null;
          parts.push({
            bytes,
            name: floors.find((floor) => floor.id === job.plan.floorId)?.name.trim() || job.plan.fileName,
            positions: job.part?.numbers ?? [],
          });
        }
        at = null;
        await withPdfExportDeadline(controller, async (signal) => {
          const [{ joinPlanPdfs }, exportModule] = await Promise.all([
            import("@/lib/pdf-export/join-plans"),
            loadDownloadExportModule(signal),
          ]);
          const blob = new Blob([(await joinPlanPdfs(parts, signal)) as BlobPart], { type: "application/pdf" });
          if (runRef.current !== run || signal.aborted) return;
          built = { blob, fileName: exportModule.exportFileName(exportBaseName(fileName, choice, !marked)) };
          if (mode === "download") exportModule.triggerBrowserDownload(blob, built.fileName);
          if (mode === "print") exportModule.printPdfBlob(blob, built.fileName);
        });
      }
      if (runRef.current === run && !controller.signal.aborted) {
        setState({ scopeKey, status: "success", error: null });
        // PowerPoint ("slides") says so itself, once for all its plans.
        // Made from this device, it has the work that waits here too.
        if (notSent && !device && mode !== "slides") showToast(notSent, "warn");
        return built;
      }
      return null;
    } catch (caught) {
      if (caught instanceof PdfExportTimeoutError && mode !== "redact" && runRef.current === run) {
        console.error("[pdf-export] Export timed out:", caught);
        fail(named(caught.message));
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
        named(caught instanceof PdfExportError ? caught.message : unplannedFailureWords("Could not export this PDF", caught)),
      );
      return null;
    } finally {
      deviceLink.release?.();
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, [floors, ownsViewer, pageOrder, scopeKey, sharedLink, walkthroughId]);

  /** One plan by itself: saved back over its own file, on slides, or redacted. */
  const exportActiveFloor = useCallback(async (
    mode: Exclude<PdfExportMode, WalkExportMode>,
    floorId = activeFloorId,
    redactions: readonly RedactionBoxes[] = [],
  ): Promise<BuiltPdf | null> => {
    const plan = resolveExportPlan(floors, floorId, title);
    if (!plan || (mode !== "slides" && plan.format !== "pdf")) return null;
    return run(mode, () => [{ plan }], plan.fileName, undefined, redactions);
  }, [activeFloorId, floors, run, title]);

  /** The whole walk, or the pages picked from it, in one PDF. */
  const exportWalk = useCallback(async (
    mode: WalkExportMode,
    choice?: PdfExportChoice,
  ): Promise<BuiltPdf | null> => {
    const plans = exportPlans(floors, title);
    if (!plans.length) return null;
    const walkPages = { current: {} as Record<string, number> };
    const jobsOf = async (signal: AbortSignal): Promise<ExportJob[]> => {
      if (plans.length === 1 && !choice?.pages) return [{ plan: plans[0]! }];
      const { entries } = await whenExportPagesReady(walkthroughId, signal);
      const found = exportParts(entries, choice?.pages ?? null);
      walkPages.current = found.walkPages;
      const jobs = found.parts.flatMap((part) => {
        const plan = plans.find((candidate) => candidate.floorId === part.floorId);
        return plan ? [{ plan, part }] : [];
      });
      return jobs.length || entries.length ? jobs : plans.map((plan) => ({ plan }));
    };
    return run(mode, jobsOf, walkExportName(floors, title), choice, [], walkPages);
  }, [floors, run, title, walkthroughId]);

  return {
    status: visibleState.status,
    error: visibleState.error,
    /** How far a file of several plans has got: "3 of 21". */
    progress: visibleState.of ? `${(visibleState.done ?? 0) + 1} of ${visibleState.of}` : null,
    canExport: scopeKey !== null,
    scopeKey,
    exportActiveFloor,
    exportWalk,
    lastFailure: useCallback(() => failure.current, []),
  };
}
