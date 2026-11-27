import { useEffect, useState, type RefObject } from "react";
import {
  loadCachedPagePreview,
  storePagePreview,
  type CachedPagePreview,
} from "@/lib/device-cache/page-preview-cache";
import type { PdfDeviceCacheKey } from "@/lib/device-cache/pdf-byte-cache";

// A page that has not drawn yet (it is outside the render window, or still
// drawing after a fast fling) shows a small picture of itself instead of a
// white sheet. The picture is the Sheets panel's thumbnail when the device
// cache has one, or a shrunk copy of the page the last time it was drawn.
// Survey shows a plain white sheet here.

/** Same size and encoding as the Sheets panel thumbnails, so each side can
 * use the other's (page-preview-cache format v1). */
export const PAGE_PREVIEW_SCALE = 0.18;
/** The Sheets panel shows a thumbnail about this wide (CSS px). */
const PAGE_PREVIEW_MIN_WIDTH = 260;

/**
 * Scale for one page's preview. Big drawings use PAGE_PREVIEW_SCALE; a small
 * page (letter, A4) is drawn larger so its thumbnail is not a blur with thin
 * lines missing.
 */
export function pagePreviewScale(pageWidthPt: number): number {
  if (!(pageWidthPt > 0)) return PAGE_PREVIEW_SCALE;
  return Math.min(1, Math.max(PAGE_PREVIEW_SCALE, PAGE_PREVIEW_MIN_WIDTH / pageWidthPt));
}
const PAGE_PREVIEW_JPEG_QUALITY = 0.72;
const PAGE_PREVIEW_MAX_DPR = 1.5;
/** Previews load for pages this far beyond the screen, so a fling meets
 * them ready. */
const PAGE_PREVIEW_MARGIN_PX = 2400;
/** Keeps memory bounded on very large sets; the device cache keeps the rest. */
const PAGE_PREVIEW_MEMORY_LIMIT = 400;

const memory = new Map<string, CachedPagePreview>();
const rememberListeners = new Map<string, Set<(preview: CachedPagePreview) => void>>();

function onRemembered(key: string, listener: (preview: CachedPagePreview) => void) {
  let listeners = rememberListeners.get(key);
  if (!listeners) {
    listeners = new Set();
    rememberListeners.set(key, listeners);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) rememberListeners.delete(key);
  };
}

export function pagePreviewMemoryKey(
  deviceKey: PdfDeviceCacheKey | null,
  fallbackKey: string,
  pageIndex: number,
): string {
  return deviceKey
    ? `${deviceKey.assetId}|${deviceKey.storagePath}|${pageIndex}`
    : `${fallbackKey}|${pageIndex}`;
}

export function rememberPagePreview(key: string, preview: CachedPagePreview) {
  memory.delete(key);
  memory.set(key, preview);
  while (memory.size > PAGE_PREVIEW_MEMORY_LIMIT) {
    const oldest = memory.keys().next().value;
    if (oldest === undefined) break;
    memory.delete(oldest);
  }
  for (const listener of rememberListeners.get(key) ?? []) listener(preview);
}

export function recalledPagePreview(key: string): CachedPagePreview | null {
  return memory.get(key) ?? null;
}

type NearListener = (near: boolean) => void;
let sharedObserver: IntersectionObserver | null = null;
let sharedObserverClass: typeof IntersectionObserver | null = null;
const nearListeners = new WeakMap<Element, NearListener>();

function observeNear(element: Element, listener: NearListener) {
  if (typeof IntersectionObserver === "undefined") {
    listener(true);
    return () => {};
  }
  // One observer serves every page; made again if the class was replaced.
  if (!sharedObserver || sharedObserverClass !== IntersectionObserver) {
    sharedObserverClass = IntersectionObserver;
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          nearListeners.get(entry.target)?.(entry.isIntersecting);
        }
      },
      { rootMargin: `${PAGE_PREVIEW_MARGIN_PX}px` },
    );
  }
  const observer = sharedObserver;
  nearListeners.set(element, listener);
  observer.observe(element);
  return () => {
    nearListeners.delete(element);
    if (typeof observer.unobserve === "function") observer.unobserve(element);
  };
}

/** Shrinks a drawn page canvas to a preview, or null if it has no pixels. */
export function previewFromCanvas(
  source: HTMLCanvasElement,
  pageSizePt: { width: number; height: number },
  devicePixelRatio: number,
): CachedPagePreview | null {
  if (!(source.width > 0) || !(source.height > 0)) return null;
  const scale = pagePreviewScale(pageSizePt.width);
  const width = pageSizePt.width * scale;
  const height = pageSizePt.height * scale;
  const dpr = Math.min(devicePixelRatio || 1, PAGE_PREVIEW_MAX_DPR);
  const canvas = document.createElement("canvas");
  try {
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const src = canvas.toDataURL("image/jpeg", PAGE_PREVIEW_JPEG_QUALITY);
    return src.startsWith("data:image/") ? { src, width, height } : null;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function usePdfPagePreview({
  deviceKey,
  fallbackKey,
  pageIndex,
  pageShellRef,
  drawn,
  originalSize,
}: {
  deviceKey: PdfDeviceCacheKey | null;
  /** Keys memory when the file has no device-cache key. */
  fallbackKey: string;
  /** The file page drawn (a copy's source page). */
  pageIndex: number;
  pageShellRef: RefObject<HTMLElement | null>;
  /** The page's own drawing is on screen, so no preview is needed. */
  drawn: boolean;
  /** Page size in PDF points, once known. */
  originalSize: { width: number; height: number } | null;
}): CachedPagePreview | null {
  const key = pagePreviewMemoryKey(deviceKey, fallbackKey, pageIndex);
  const [loaded, setLoaded] = useState<{
    key: string;
    preview: CachedPagePreview;
  } | null>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (drawn) return;
    const node = pageShellRef.current;
    if (!node) return;
    return observeNear(node, setNear);
  }, [drawn, pageShellRef]);

  // A preview made elsewhere (the background filler, or this page's own
  // last drawing) shows as soon as it exists.
  useEffect(() => {
    if (drawn) return;
    return onRemembered(key, (preview) => setLoaded({ key, preview }));
  }, [drawn, key]);

  // Load the preview when an undrawn page comes near the screen.
  useEffect(() => {
    if (drawn || !near) return;
    if (loaded?.key === key) return;
    let canceled = false;
    const remembered = recalledPagePreview(key);
    if (remembered) {
      queueMicrotask(() => {
        if (!canceled) setLoaded({ key, preview: remembered });
      });
      return () => {
        canceled = true;
      };
    }
    if (!deviceKey) return;
    void loadCachedPagePreview(deviceKey, pageIndex).then((cached) => {
      if (canceled || !cached) return;
      rememberPagePreview(key, cached);
      setLoaded({ key, preview: cached });
    });
    return () => {
      canceled = true;
    };
  }, [deviceKey, drawn, key, loaded?.key, near, pageIndex]);

  // Once the page draws, keep a shrunk copy for the next time it is off
  // screen, unless one exists. Done after the frame so drawing is not held.
  useEffect(() => {
    if (!drawn || !originalSize) return;
    if (recalledPagePreview(key)) return;
    let canceled = false;
    const timer = window.setTimeout(() => {
      if (canceled || recalledPagePreview(key)) return;
      const canvas = pageShellRef.current?.querySelector<HTMLCanvasElement>(
        "[data-pdf-base-raster] canvas",
      );
      if (!canvas) return;
      const preview = previewFromCanvas(
        canvas,
        originalSize,
        window.devicePixelRatio,
      );
      if (!preview) return;
      rememberPagePreview(key, preview);
      if (deviceKey) void storePagePreview(deviceKey, pageIndex, preview);
    }, 250);
    return () => {
      canceled = true;
      window.clearTimeout(timer);
    };
  }, [deviceKey, drawn, key, originalSize, pageIndex, pageShellRef]);

  if (drawn) return null;
  return loaded?.key === key ? loaded.preview : recalledPagePreview(key);
}

type PreviewablePdfPage = {
  getViewport: (input: { scale: number }) => { width: number; height: number };
  render: (input: {
    canvasContext: CanvasRenderingContext2D;
    viewport: unknown;
    background?: string;
  }) => { promise: Promise<unknown>; cancel?: () => void };
  cleanup?: () => void;
};
type PreviewablePdf = { getPage: (pageNumber: number) => Promise<unknown> };

/** Renders a page straight to a preview, as the Sheets panel does. */
async function renderPagePreview(
  pdf: PreviewablePdf,
  pageIndex: number,
): Promise<CachedPagePreview | null> {
  const page = (await pdf.getPage(pageIndex + 1)) as PreviewablePdfPage;
  const viewport = page.getViewport({
    scale: pagePreviewScale(page.getViewport({ scale: 1 }).width),
  });
  const dpr = Math.min(window.devicePixelRatio || 1, PAGE_PREVIEW_MAX_DPR);
  const canvas = document.createElement("canvas");
  try {
    canvas.width = Math.max(1, Math.round(viewport.width * dpr));
    canvas.height = Math.max(1, Math.round(viewport.height * dpr));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;
    context.scale(dpr, dpr);
    context.fillStyle = "#fff";
    context.fillRect(0, 0, viewport.width, viewport.height);
    await page.render({
      canvasContext: context,
      viewport,
      background: "rgb(255, 255, 255)",
    }).promise;
    const src = canvas.toDataURL("image/jpeg", PAGE_PREVIEW_JPEG_QUALITY);
    return src.startsWith("data:image/")
      ? { src, width: viewport.width, height: viewport.height }
      : null;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup?.();
  }
}

function waitForIdle(signal: { canceled: boolean }): Promise<void> {
  return new Promise((resolve) => {
    if (signal.canceled) return resolve();
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(() => resolve(), { timeout: 1500 });
    } else {
      window.setTimeout(resolve, 50);
    }
  });
}

/**
 * Makes previews, one page at a time in idle moments, for the pages around
 * the ones on screen, nearest first, so a fling lands on pictures rather
 * than white sheets. Stops at the first `isBusy()` and when canceled.
 */
export async function fillPagePreviews({
  pdf,
  deviceKey,
  fallbackKey,
  pageIndices,
  isBusy,
  signal,
}: {
  pdf: PreviewablePdf;
  deviceKey: PdfDeviceCacheKey | null;
  fallbackKey: string;
  pageIndices: number[];
  isBusy: () => boolean;
  signal: { canceled: boolean };
}): Promise<void> {
  for (const pageIndex of pageIndices) {
    if (signal.canceled) return;
    const key = pagePreviewMemoryKey(deviceKey, fallbackKey, pageIndex);
    if (recalledPagePreview(key)) continue;
    if (deviceKey) {
      const cached = await loadCachedPagePreview(deviceKey, pageIndex);
      if (signal.canceled) return;
      if (cached) {
        rememberPagePreview(key, cached);
        continue;
      }
    }
    await waitForIdle(signal);
    if (signal.canceled || isBusy()) return;
    try {
      const preview = await renderPagePreview(pdf, pageIndex);
      if (!preview) continue;
      rememberPagePreview(key, preview);
      if (deviceKey) void storePagePreview(deviceKey, pageIndex, preview);
    } catch {
      // A page that cannot be previewed keeps its white sheet.
    }
  }
}

/** Page indices within `radius` of the pages on screen, nearest first. */
export function previewFillOrder(
  visible: Iterable<number>,
  totalPages: number,
  radius: number,
): number[] {
  const shown = [...visible].sort((a, b) => a - b);
  if (shown.length === 0 || totalPages <= 0) return [];
  const first = shown[0];
  const last = shown[shown.length - 1];
  const order: number[] = [];
  for (let index = first; index <= last; index += 1) order.push(index);
  for (let step = 1; step <= radius; step += 1) {
    if (last + step < totalPages) order.push(last + step);
    if (first - step >= 0) order.push(first - step);
  }
  return order;
}
