"use client";

import { useEffect, useMemo, useState } from "react";
import { FloorPlanThumb, kindForId } from "./floor-plan-thumb";

type Thumbnail = {
  format: string;
  signedUrl: string | null;
  originalFilename: string | null;
  width: number | null;
  height: number | null;
};

type CachedPdfThumb = {
  dataUrl: string;
  aspect: string;
};

type PdfDocumentProxyLike = {
  getPage(pageNumber: number): Promise<{
    getViewport(options: { scale: number }): { width: number; height: number };
    render(options: {
      canvas: HTMLCanvasElement;
      canvasContext: CanvasRenderingContext2D;
      viewport: { width: number; height: number };
    }): { promise: Promise<void> };
  }>;
};

const pdfThumbMemoryCache = new Map<string, CachedPdfThumb>();

function readCachedPdfThumb(key: string): CachedPdfThumb | null {
  const memory = pdfThumbMemoryCache.get(key);
  if (memory) return memory;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedPdfThumb;
    if (!parsed.dataUrl || !parsed.aspect) return null;
    pdfThumbMemoryCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedPdfThumb(key: string, value: CachedPdfThumb) {
  pdfThumbMemoryCache.set(key, value);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or unavailable. Memory cache still covers this tab.
  }
}

function aspectFromSize(width: number | null, height: number | null) {
  if (width && height && width > 0 && height > 0) return `${width} / ${height}`;
  return "4 / 3";
}

export function WalkthroughThumbnail({
  walkthroughId,
  thumbnail,
}: {
  walkthroughId: string;
  thumbnail?: Thumbnail;
}) {
  const format = thumbnail?.format?.toLowerCase() ?? "";
  const url = thumbnail?.signedUrl ?? null;
  const fallbackAspect = aspectFromSize(
    thumbnail?.width ?? null,
    thumbnail?.height ?? null,
  );

  if (url && format === "pdf") {
    return <PdfThumbnail url={url} fallbackAspect={fallbackAspect} />;
  }

  if (url && ["png", "jpeg", "jpg", "webp"].includes(format)) {
    return (
      <ImageThumbnail
        url={url}
        alt={thumbnail?.originalFilename ?? "Walkthrough preview"}
        fallbackAspect={fallbackAspect}
      />
    );
  }

  return (
    <div
      className="flex w-full items-center justify-center bg-[var(--paper-deep)]"
      style={{ aspectRatio: "4 / 3", color: "var(--rule-strong)" }}
    >
      <FloorPlanThumb kind={kindForId(walkthroughId)} className="h-[82%] w-[72%]" />
    </div>
  );
}

function PdfThumbnail({
  url,
  fallbackAspect,
}: {
  url: string;
  fallbackAspect: string;
}) {
  const cacheKey = useMemo(() => `walkthrough:pdf-thumb:v2:${url}`, [url]);
  const [thumb, setThumb] = useState<CachedPdfThumb | null>(null);

  useEffect(() => {
    const cached = readCachedPdfThumb(cacheKey);
    if (cached) setThumb(cached);
  }, [cacheKey]);

  useEffect(() => {
    if (thumb) return;
    const cached = readCachedPdfThumb(cacheKey);
    if (cached) {
      setThumb(cached);
      return;
    }
    let cancelled = false;
    let task: { promise: Promise<unknown>; destroy: () => void } | null = null;

    async function renderThumb() {
      try {
        const { pdfjs } = await import("react-pdf");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        task = pdfjs.getDocument(url);
        const pdf = (await task.promise) as PdfDocumentProxyLike;
        if (cancelled) return;
        const page = await pdf.getPage(1);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const targetWidth = 180;
        const scale = targetWidth / base.width;
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        if (!context) return;
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        await page.render({
          canvas,
          canvasContext: context,
          viewport,
        }).promise;
        if (cancelled) return;
        const next = {
          dataUrl: canvas.toDataURL("image/jpeg", 0.58),
          aspect: `${base.width} / ${base.height}`,
        };
        writeCachedPdfThumb(cacheKey, next);
        setThumb(next);
      } catch {
        // Keep the instant placeholder if PDF rendering fails.
      }
    }

    void renderThumb();
    return () => {
      cancelled = true;
      task?.destroy();
    };
  }, [cacheKey, thumb, url]);

  return (
    <div
      className="w-full overflow-hidden bg-white"
      style={{ aspectRatio: thumb?.aspect ?? fallbackAspect }}
    >
      {thumb ? (
        // Data URLs are generated client-side and already tiny.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumb.dataUrl}
          alt="Walkthrough preview"
          className="h-full w-full object-contain"
          draggable={false}
        />
      ) : (
        <ThumbnailLoading />
      )}
    </div>
  );
}

function ImageThumbnail({
  url,
  alt,
  fallbackAspect,
}: {
  url: string;
  alt: string;
  fallbackAspect: string;
}) {
  const [aspect, setAspect] = useState(fallbackAspect);

  return (
    <div
      className="w-full overflow-hidden bg-white"
      style={{ aspectRatio: aspect }}
    >
      {/* Raw <img> is intentional: these are short-lived Supabase signed URLs.
          next/image can cache a URL after the storage signature expires. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={alt}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        className="h-full w-full object-contain"
        draggable={false}
        onLoad={(event) => {
          const img = event.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            setAspect(`${img.naturalWidth} / ${img.naturalHeight}`);
          }
        }}
      />
    </div>
  );
}

function ThumbnailLoading() {
  return <div className="h-full w-full bg-white" />;
}
