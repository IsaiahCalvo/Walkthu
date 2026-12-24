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

import { useEffect, useMemo, useRef, useState } from "react";
import type { FloorAssetRecord, FloorRecord } from "@/lib/walkthroughs";
import { resolveActiveFloorAsset } from "../floor-rail-model";
import type { AddedPage } from "../page-order-display";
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

/** Same file, same session: a refreshed signed link does not reopen it. */
function fileIdentity(file: FloorFile) {
  return `${file.floorId}\u0000${file.asset.id}\u0000${file.asset.storage_path || file.signedUrl}`;
}

async function decodeImage(file: FloorFile): Promise<SheetImage> {
  const response = await fetch(file.signedUrl);
  if (!response.ok) throw new Error(`Image ${response.status}`);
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
        sourcePageIndex: extra.sourcePageIndex,
        turn,
      });
      continue;
    }
    specs.push({ key, kind: "pdf", floorId, sourcePageIndex: extra ? extra.sourcePageIndex : pageIndex, turn });
  }
  return specs;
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
}): { document: SheetDocument | null; states: Readonly<Record<string, FloorOpenState>> } {
  const files = useMemo(() => floorFiles(floors), [floors]);
  const [docs, setDocs] = useState<ReadonlyMap<string, PdfDocLike>>(() => new Map());
  const [images, setImages] = useState<ReadonlyMap<string, SheetImage>>(() => new Map());
  const [states, setStates] = useState<Record<string, FloorOpenState>>({});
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
            setStates((prev) => ({ ...prev, [file.floorId]: "open" }));
          },
          () => {
            if (!cancelled) setStates((prev) => ({ ...prev, [file.floorId]: "failed" }));
          },
        );
        continue;
      }
      const worker = sharedWorker(engine);
      const params = { ...RANGE_OPTIONS, ...engine.assetOptions(engine.pdfjs), ...(worker ? { worker } : {}) };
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
          setStates((prev) => ({ ...prev, [file.floorId]: "open" }));
          onPagesLoadedRef.current(file.floorId, doc.numPages);
        },
        () => {
          if (!cancelled) setStates((prev) => ({ ...prev, [file.floorId]: "failed" }));
        },
      );
    }
    // `identities` stands for `files` (a new floors array with the same files changes nothing).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, identities]);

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
    // floor that failed to open is left out (its rail row says so); a photo
    // that failed shows as a blank sheet so its Nodes keep their page.
    for (const spec of specs) {
      const ready = spec.kind === "image" ? images.has(spec.floorId) : docs.has(spec.floorId);
      if (!ready && states[spec.floorId] !== "failed") return null;
    }
    const pages = specs.filter((spec) => spec.kind === "image" || docs.has(spec.floorId));
    const fingerprint = pages
      .map((spec) => `${spec.key}@${spec.turn ?? 0}`)
      .join("|");
    return createSheetDocument({ pages, floorDocs: docs, floorImages: images, fingerprint, keepPreviews });
  }, [docs, images, keepPreviews, specs, states]);

  return { document, states };
}
