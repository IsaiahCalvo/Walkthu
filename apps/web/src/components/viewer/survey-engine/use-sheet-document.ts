"use client";

// Opens every floor's file for the Survey page engine (KAL-953) and builds
// the one sheet document the engine shows (sheet-document.ts).
//
// PDFs open with pdf.js 6.4 (the engine's own copy, not react-pdf's 5.4),
// with the same range options and the same device / link / R2 fallback order
// as the react-pdf viewer (pdf-source.ts). Photo floors are decoded once to a
// bitmap. Page counts go to the viewer as they arrive, as the react-pdf
// renderer reports them, so the rail, the page order and the Nodes see the
// same counts on both engines.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { forgetPdfPassword, isPdfPasswordError, pdfPasswordFor, rememberPdfPassword } from "@/lib/pdf-passwords";
import { askAgainForPdfReader } from "@/lib/pdf-reader";
import type { FloorAssetRecord, FloorRecord } from "@/lib/walkthroughs";
import { resolveActiveFloorAsset } from "../floor-rail-model";
import type { AddedPage } from "../page-order-display";
import { noteRailPageShape } from "../rail-page-shapes";
import { isAddedPageIndex } from "@/lib/page-order";
import { openFloorPdf } from "./pdf-source";
import {
  createSheetDocument,
  type PdfDocLike,
  type SheetDocument,
  type SheetImage,
  type SheetPageSpec,
} from "./sheet-document";

/** As pdf-renderer.tsx: stream the first response, 512 KiB range chunks after. */
const RANGE_OPTIONS = {
  disableStream: false,
  // Every floor opens at once, so fetch only the ranges the engine draws
  // (a phone holds many floors; the old viewer opened one page at a time).
  disableAutoFetch: true,
  rangeChunkSize: 512 * 1024,
  isEvalSupported: false,
} as const;

type PdfjsModule = {
  getDocument: (params: Record<string, unknown>) => {
    promise: Promise<PdfDocLike & { destroy?: () => Promise<void>; getData?: () => Promise<Uint8Array> }>;
    destroy: () => unknown;
  };
  GlobalWorkerOptions: { workerSrc: string };
  /** One worker thread for all of a viewer's floors (pdf.js PDFWorker). */
  PDFWorker?: new (params?: Record<string, unknown>) => { destroy: () => void };
  version?: string;
};

export type SheetEngineModule = {
  pdfjs: PdfjsModule;
  assetOptions: (pdfjs: PdfjsModule) => Record<string, unknown>;
};

type FloorFile =
  | { floorId: string; kind: "pdf"; asset: FloorAssetRecord; signedUrl: string }
  | { floorId: string; kind: "image"; asset: FloorAssetRecord; signedUrl: string };

export type FloorOpenState = "opening" | "open" | "failed";

/** Why a file did not open: Survey's kinds (PDFViewer.jsx pdfLoadError). */
export type FloorOpenFailure = "locked" | "wrong-password" | "offline" | "unreached" | "server" | "missing" | "broken";

// Safari says "Load failed" where Chrome says "Failed to fetch". pdf.js's own
// reader that did not load says nothing about the file.
const UNREACHED = /failed to fetch|load failed|network|fake worker/i;
const NO_READER = /fake worker/i;

export function floorOpenFailure(error: unknown, typedPassword: boolean): FloorOpenFailure {
  if (isPdfPasswordError(error)) return typedPassword ? "wrong-password" : "locked";
  const { name, status } = (error ?? {}) as { name?: string; status?: number };
  // Bytes that are no PDF are broken with or without a connection.
  if (name === "InvalidPDFException" || name === "FormatError") return "broken";
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
  if (status === 404 || status === 410 || name === "MissingPDFException") return "missing";
  // A file that could not be fetched is not a broken file.
  if (status) return "server";
  if (status === 0 || UNREACHED.test((error as Error | undefined)?.message ?? "")) return "unreached";
  return "broken";
}

function floorFiles(floors: readonly FloorRecord[]): FloorFile[] {
  const files: FloorFile[] = [];
  for (const floor of floors) {
    const asset = resolveActiveFloorAsset(floor);
    if (!asset?.signedUrl) continue;
    files.push({
      floorId: floor.id,
      kind: asset.format === "pdf" ? "pdf" : "image",
      asset,
      signedUrl: asset.signedUrl,
    });
  }
  return files;
}

function dropKey<V>(record: Record<string, V>, key: string): Record<string, V> {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

/** Same file, same session: a refreshed signed link does not reopen it. */
function fileIdentity(file: FloorFile) {
  return `${file.floorId}\u0000${file.asset.id}\u0000${file.asset.storage_path || file.signedUrl}`;
}

async function decodeImage(file: FloorFile): Promise<SheetImage> {
  const response = await fetch(file.signedUrl);
  if (!response.ok) throw Object.assign(new Error(`Image ${response.status}`), { status: response.status });
  if (file.asset.format === "heic") {
    const { default: decode } = await import("heic-decode");
    const decoded = await decode({ buffer: new Uint8Array(await response.arrayBuffer()) });
    const data = new ImageData(new Uint8ClampedArray(decoded.data), decoded.width, decoded.height);
    const bitmap = await createImageBitmap(data);
    return { source: bitmap, width: bitmap.width, height: bitmap.height };
  }
  const bitmap = await createImageBitmap(await response.blob());
  return { source: bitmap, width: bitmap.width, height: bitmap.height };
}

/**
 * The pages the engine shows, in Walkthru's order: the visible page keys of
 * the page-order layout, each from its floor's file, a copy from its source
 * page, a blank page at its size, a photo floor as its one page.
 */
export function sheetPageSpecs({
  visibleKeys,
  floors,
  rotations,
  addedPages,
}: {
  visibleKeys: readonly string[];
  floors: readonly FloorRecord[];
  rotations: Readonly<Record<string, number>>;
  addedPages: readonly AddedPage[];
}): SheetPageSpec[] {
  const formats = new Map<string, string>();
  for (const floor of floors) {
    const asset = resolveActiveFloorAsset(floor);
    if (asset?.signedUrl) formats.set(floor.id, asset.format);
  }
  const added = new Map(addedPages.map((page) => [`${page.floorId}:${page.pageIndex}`, page]));
  const specs: SheetPageSpec[] = [];
  for (const key of visibleKeys) {
    const split = key.lastIndexOf(":");
    const floorId = key.slice(0, split);
    const pageIndex = Number(key.slice(split + 1));
    const format = formats.get(floorId);
    if (!format || !Number.isSafeInteger(pageIndex)) continue;
    const turn = rotations[key] ?? 0;
    if (format !== "pdf") {
      if (pageIndex === 0) specs.push({ key, kind: "image", floorId, turn });
      continue;
    }
    const extra = isAddedPageIndex(pageIndex) ? added.get(key) : undefined;
    if (isAddedPageIndex(pageIndex) && !extra) continue;
    if (extra?.blank) {
      specs.push({
        key,
        kind: "blank",
        floorId,
        widthPt: extra.widthPt,
        heightPt: extra.heightPt,
        paper: extra.paper,
        sourcePageIndex: extra.sourcePageIndex,
        turn,
      });
      continue;
    }
    specs.push({ key, kind: "pdf", floorId, sourcePageIndex: extra ? extra.sourcePageIndex : pageIndex, turn });
  }
  return specs;
}

/** The file itself may be fine: it did not get here. */
function lostOnTheWay(why: FloorOpenFailure | undefined) {
  return why === "offline" || why === "unreached" || why === "server";
}

export function useSheetDocument({
  floors,
  engine,
  layout,
  onPagesLoaded,
  keepPreviews = true,
}: {
  floors: readonly FloorRecord[];
  /** The engine's pdf.js, loaded with the engine (null until then). */
  engine: SheetEngineModule | null;
  /** Null until every PDF floor's page count is known. */
  layout: {
    ready: boolean;
    visibleKeys: readonly string[];
    rotations: Readonly<Record<string, number>>;
    addedPages: readonly AddedPage[];
  };
  onPagesLoaded: (floorId: string, pageCount: number) => void;
  /** False keeps no small pictures of the pages on this device. */
  keepPreviews?: boolean;
}): {
  document: SheetDocument | null;
  states: Readonly<Record<string, FloorOpenState>>;
  /** Each file that did not open, and why. */
  failures: Readonly<Record<string, FloorOpenFailure>>;
  /** Opens a failed file again, with the password typed for it if there is one. */
  retry: (floorId: string, password?: string) => void;
} {
  const files = useMemo(() => floorFiles(floors), [floors]);
  const [docs, setDocs] = useState<ReadonlyMap<string, PdfDocLike>>(() => new Map());
  const [images, setImages] = useState<ReadonlyMap<string, SheetImage>>(() => new Map());
  const [states, setStates] = useState<Record<string, FloorOpenState>>({});
  const [failures, setFailures] = useState<Record<string, FloorOpenFailure>>({});
  const [attempt, setAttempt] = useState(0);
  const onPagesLoadedRef = useRef(onPagesLoaded);
  useEffect(() => {
    onPagesLoadedRef.current = onPagesLoaded;
  }, [onPagesLoaded]);
  // Each open file by identity, so a refreshed signed link keeps its session.
  const openRef = useRef(
    new Map<string, { floorId: string; cancel: () => void; destroy: () => void }>(),
  );

  // One pdf.js worker thread shared by every floor of this viewer, not one
  // per floor; it goes when the viewer does.
  const workerRef = useRef<{ engine: SheetEngineModule; worker: { destroy: () => void } } | null>(null);
  const sharedWorker = (current: SheetEngineModule) => {
    if (!current.pdfjs.PDFWorker) return null;
    if (workerRef.current?.engine !== current) {
      workerRef.current?.worker.destroy();
      askAgainForPdfReader(current.pdfjs);
      workerRef.current = { engine: current, worker: new current.pdfjs.PDFWorker({ name: "walkthru-survey-engine" }) };
    }
    return workerRef.current.worker;
  };
  const identities = files.map(fileIdentity).join("\u0001");
  useEffect(() => {
    if (!engine) return;
    const open = openRef.current;
    const wanted = new Set(files.map(fileIdentity));
    const without = <V,>(map: ReadonlyMap<string, V>, floorId: string) => {
      if (!map.has(floorId)) return map;
      const next = new Map(map);
      next.delete(floorId);
      return next;
    };
    for (const [identity, session] of open) {
      if (wanted.has(identity)) continue;
      session.cancel();
      session.destroy();
      open.delete(identity);
      // A replaced or removed file's pages wait for the new file.
      setDocs((prev) => without(prev, session.floorId));
      setImages((prev) => without(prev, session.floorId));
      setFailures((prev) => dropKey(prev, session.floorId));
    }
    for (const file of files) {
      const identity = fileIdentity(file);
      if (open.has(identity)) continue;
      let cancelled = false;
      let destroyDoc: (() => void) | null = null;
      open.set(identity, {
        floorId: file.floorId,
        cancel: () => {
          cancelled = true;
        },
        destroy: () => destroyDoc?.(),
      });
      setStates((prev) => ({ ...prev, [file.floorId]: "opening" }));
      if (file.kind === "image") {
        void decodeImage(file).then(
          (image) => {
            if (cancelled) return;
            setImages((prev) => new Map(prev).set(file.floorId, image));
            setFailures((prev) => dropKey(prev, file.floorId));
            setStates((prev) => ({ ...prev, [file.floorId]: "open" }));
          },
          (error: unknown) => {
            if (cancelled) return;
            setFailures((prev) => ({ ...prev, [file.floorId]: floorOpenFailure(error, false) }));
            setStates((prev) => ({ ...prev, [file.floorId]: "failed" }));
          },
        );
        continue;
      }
      const worker = sharedWorker(engine);
      const password = pdfPasswordFor(file.asset.id);
      const params = {
        ...RANGE_OPTIONS,
        ...engine.assetOptions(engine.pdfjs),
        ...(worker ? { worker } : {}),
        ...(password === undefined ? {} : { password }),
      };
      void openFloorPdf({
        signedUrl: file.signedUrl,
        assetId: file.asset.id,
        storagePath: file.asset.storage_path || null,
        open: (p) => engine.pdfjs.getDocument(p),
        params,
        isCancelled: () => cancelled,
      }).then(
        ({ doc }) => {
          destroyDoc = () => void doc.destroy?.().catch(() => {});
          if (cancelled) {
            destroyDoc();
            return;
          }
          setDocs((prev) => new Map(prev).set(file.floorId, doc));
          setFailures((prev) => dropKey(prev, file.floorId));
          setStates((prev) => ({ ...prev, [file.floorId]: "open" }));
          onPagesLoadedRef.current(file.floorId, doc.numPages);
        },
        (error: unknown) => {
          // A worker with no reader stays without one: the next try starts its own.
          if (workerRef.current?.worker === worker && NO_READER.test(String((error as Error | undefined)?.message))) {
            workerRef.current?.worker.destroy();
            workerRef.current = null;
          }
          if (cancelled) return;
          const why = floorOpenFailure(error, password !== undefined);
          // A wrong password is not tried again on the next open.
          if (why === "wrong-password") forgetPdfPassword(file.asset.id);
          setFailures((prev) => ({ ...prev, [file.floorId]: why }));
          setStates((prev) => ({ ...prev, [file.floorId]: "failed" }));
        },
      );
    }
    // `identities` stands for `files` (a new floors array with the same files changes nothing).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, identities, attempt]);

  const filesRef = useRef(files);
  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  const failuresRef = useRef(failures);
  useEffect(() => {
    failuresRef.current = failures;
  }, [failures]);
  const retry = useCallback((floorId: string, password?: string) => {
    const file = filesRef.current.find((candidate) => candidate.floorId === floorId);
    if (!file) return;
    if (password !== undefined) rememberPdfPassword(file.asset.id, password);
    // One lost connection fails every file of a walk: one press tries them all.
    const again =
      password === undefined && lostOnTheWay(failuresRef.current[floorId])
        ? filesRef.current.filter((candidate) => lostOnTheWay(failuresRef.current[candidate.floorId]))
        : [file];
    for (const one of again) {
      const identity = fileIdentity(one);
      const session = openRef.current.get(identity);
      session?.cancel();
      session?.destroy();
      openRef.current.delete(identity);
    }
    // A locked file's card stays up while its password is tried, as Survey's.
    if (password === undefined) {
      setFailures((prev) => again.reduce((left, one) => dropKey(left, one.floorId), prev));
    }
    setAttempt((value) => value + 1);
  }, []);
  // As Survey: a file that got lost on the way opens by itself once the
  // connection is back.
  useEffect(() => {
    const back = () => {
      const lost = filesRef.current.find((file) => lostOnTheWay(failuresRef.current[file.floorId]));
      if (lost) retry(lost.floorId);
    };
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [retry]);

  useEffect(() => {
    const open = openRef.current;
    return () => {
      for (const session of open.values()) {
        session.cancel();
        session.destroy();
      }
      open.clear();
      workerRef.current?.worker.destroy();
      workerRef.current = null;
    };
  }, []);

  const latestSpecs = useMemo(
    () =>
      layout.ready
        ? sheetPageSpecs({
            visibleKeys: layout.visibleKeys,
            floors,
            rotations: layout.rotations,
            addedPages: layout.addedPages,
          })
        : null,
    [floors, layout.addedPages, layout.ready, layout.rotations, layout.visibleKeys],
  );
  // Fresh walk details with the same pages keep the open sheet: a new one
  // would open again, view and all.
  const [specs, setSpecs] = useState(latestSpecs);
  if (specs !== latestSpecs && JSON.stringify(specs) !== JSON.stringify(latestSpecs)) setSpecs(latestSpecs);

  const document = useMemo(() => {
    if (!specs) return null;
    // Wait for every file the pages need, so the engine lays out once. A
    // floor that failed to open is left out, and a card says why.
    for (const spec of specs) {
      const ready = spec.kind === "image" ? images.has(spec.floorId) : docs.has(spec.floorId);
      if (!ready && states[spec.floorId] !== "failed") return null;
    }
    const pages = specs.filter((spec) => spec.kind === "image" || docs.has(spec.floorId));
    const fingerprint = pages
      .map((spec) => `${spec.key}@${spec.turn ?? 0}`)
      .join("|");
    return createSheetDocument({ pages, floorDocs: docs, floorImages: images, fingerprint, keepPreviews, onFilePageSize: noteRailPageShape });
  }, [docs, images, keepPreviews, specs, states]);

  return { document, states, failures, retry };
}
