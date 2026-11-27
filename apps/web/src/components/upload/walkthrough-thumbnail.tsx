"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  loadLiveThumbnail,
  onLiveThumbnailChanged,
  type LiveThumbnail,
} from "@/lib/device-cache/live-thumbnail-cache";
import { FloorPlanThumb, kindForId } from "./floor-plan-thumb";

type ThumbnailRotation = 0 | 90 | 180 | 270;

type Thumbnail = {
  format: string;
  signedUrl: string | null;
  originalFilename: string | null;
  width: number | null;
  height: number | null;
  rotation?: 90 | 180 | 270;
};

type CachedPdfThumb = {
  dataUrl: string;
  aspect: string;
};

const pdfThumbMemoryCache = new Map<string, CachedPdfThumb>();
const PDF_THUMBNAIL_INTENT_DELAY_MS = 300;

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

function isQuarterTurn(rotation: ThumbnailRotation) {
  return rotation === 90 || rotation === 270;
}

function aspectFromSize(
  width: number | null,
  height: number | null,
  rotation: ThumbnailRotation = 0,
) {
  if (width && height && width > 0 && height > 0) {
    return isQuarterTurn(rotation)
      ? `${height} / ${width}`
      : `${width} / ${height}`;
  }
  return isQuarterTurn(rotation) ? "3 / 4" : "4 / 3";
}

function rotatedImageStyle(rotation: ThumbnailRotation) {
  if (!rotation) return undefined;
  if (isQuarterTurn(rotation)) {
    return {
      position: "absolute" as const,
      top: "50%",
      left: "50%",
      width: "100cqh",
      height: "100cqw",
      maxWidth: "none",
      maxHeight: "none",
      transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
    };
  }
  return { transform: `rotate(${rotation}deg)` };
}

/**
 * The picture the viewer last made of this walkthrough on this device, with
 * nodes and markup. Null until loaded, so the server render still matches.
 */
function useLiveThumbnail(walkthroughId: string) {
  const [live, setLive] = useState<LiveThumbnail | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void loadLiveThumbnail(walkthroughId).then((next) => {
        if (!cancelled && next) setLive(next);
      });
    };
    load();
    const stop = onLiveThumbnailChanged((changedId) => {
      if (changedId === walkthroughId) load();
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [walkthroughId]);
  return live;
}

export function WalkthroughThumbnail({
  walkthroughId,
  thumbnail,
}: {
  walkthroughId: string;
  thumbnail?: Thumbnail;
}) {
  const live = useLiveThumbnail(walkthroughId);
  const serverRotation = thumbnail?.rotation;
  const usableLive =
    live && (!serverRotation || live.rotation !== undefined) ? live : null;
  if (usableLive) {
    return (
      <div
        className="w-full overflow-hidden bg-white"
        style={{ aspectRatio: `${usableLive.width} / ${usableLive.height}` }}
      >
        {/* Data URL made on this device by the viewer. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          data-live-thumbnail="true"
          data-thumbnail-rotation={usableLive.rotation || undefined}
          src={usableLive.src}
          alt="Walkthrough preview"
          className="h-full w-full object-contain"
          draggable={false}
        />
      </div>
    );
  }
  return (
    <ServerThumbnail walkthroughId={walkthroughId} thumbnail={thumbnail} />
  );
}

function ServerThumbnail({
  walkthroughId,
  thumbnail,
}: {
  walkthroughId: string;
  thumbnail?: Thumbnail;
}) {
  const format = thumbnail?.format?.toLowerCase() ?? "";
  const url = thumbnail?.signedUrl ?? null;
  const rotation: ThumbnailRotation = thumbnail?.rotation ?? 0;
  const fallbackAspect = aspectFromSize(
    thumbnail?.width ?? null,
    thumbnail?.height ?? null,
    rotation,
  );

  if (url && format === "pdf") {
    return (
      <PdfThumbnail
        key={url}
        url={url}
        fallbackAspect={fallbackAspect}
        rotation={rotation}
      />
    );
  }

  if (url && ["png", "jpeg", "jpg", "webp"].includes(format)) {
    return (
      <ImageThumbnail
        url={url}
        alt={thumbnail?.originalFilename ?? "Walkthrough preview"}
        fallbackAspect={fallbackAspect}
        rotation={rotation}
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
  rotation,
}: {
  url: string;
  fallbackAspect: string;
  rotation: ThumbnailRotation;
}) {
  const cacheKey = useMemo(() => `walkthrough:pdf-thumb:v2:${url}`, [url]);
  // Match SSR first, then swap cached content into the fixed-size frame.
  const [thumb, setThumb] = useState<CachedPdfThumb | null>(null);
  const [renderRequested, setRenderRequested] = useState(false);
  const renderIntentTimerRef = useRef<number | null>(null);

  function cancelRenderIntent() {
    if (renderIntentTimerRef.current !== null) {
      window.clearTimeout(renderIntentTimerRef.current);
      renderIntentTimerRef.current = null;
    }
    setRenderRequested(false);
  }

  function scheduleRenderIntent() {
    if (renderIntentTimerRef.current !== null) return;
    renderIntentTimerRef.current = window.setTimeout(() => {
      renderIntentTimerRef.current = null;
      setRenderRequested(true);
    }, PDF_THUMBNAIL_INTENT_DELAY_MS);
  }

  useEffect(() => {
    return () => {
      if (renderIntentTimerRef.current !== null) {
        window.clearTimeout(renderIntentTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let task: { promise: Promise<unknown>; destroy: () => void } | null = null;

    async function renderThumb() {
      try {
        const { renderPdfThumbnail } = await import("./pdf-thumbnail-renderer");
        if (cancelled) return;
        const next = await renderPdfThumbnail(url, (nextTask) => {
          task = nextTask;
          if (cancelled) nextTask.destroy();
        });
        if (cancelled) return;
        if (!next) return;
        writeCachedPdfThumb(cacheKey, next);
        setThumb(next);
      } catch {
        // Keep the instant placeholder if PDF rendering fails.
      }
    }

    queueMicrotask(() => {
      if (cancelled) return;
      const cached = readCachedPdfThumb(cacheKey);
      if (cached) {
        setThumb(cached);
        return;
      }
      if (renderRequested) void renderThumb();
    });

    return () => {
      cancelled = true;
      task?.destroy();
    };
  }, [cacheKey, renderRequested, url]);

  const quarterTurn = isQuarterTurn(rotation);
  return (
    <div
      className="relative w-full overflow-hidden bg-white"
      style={{
        aspectRatio: fallbackAspect,
        ...(quarterTurn ? { containerType: "size" as const } : {}),
      }}
      onPointerEnter={scheduleRenderIntent}
      onPointerLeave={cancelRenderIntent}
      onPointerDown={cancelRenderIntent}
    >
      {thumb ? (
        // Data URLs are generated client-side and already tiny.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumb.dataUrl}
          alt="Walkthrough preview"
          data-thumbnail-rotation={rotation || undefined}
          className={quarterTurn ? "object-contain" : "h-full w-full object-contain"}
          style={rotatedImageStyle(rotation)}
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
  rotation,
}: {
  url: string;
  alt: string;
  fallbackAspect: string;
  rotation: ThumbnailRotation;
}) {
  const [aspect, setAspect] = useState(fallbackAspect);
  const quarterTurn = isQuarterTurn(rotation);

  return (
    <div
      className="relative w-full overflow-hidden bg-white"
      style={{
        aspectRatio: aspect,
        ...(quarterTurn ? { containerType: "size" as const } : {}),
      }}
    >
      {/* Raw <img> is intentional: these are short-lived Supabase signed URLs.
          next/image can cache a URL after the storage signature expires. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={alt}
        data-thumbnail-rotation={rotation || undefined}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        className={quarterTurn ? "object-contain" : "h-full w-full object-contain"}
        style={rotatedImageStyle(rotation)}
        draggable={false}
        onLoad={(event) => {
          const img = event.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            setAspect(aspectFromSize(img.naturalWidth, img.naturalHeight, rotation));
          }
        }}
      />
    </div>
  );
}

function ThumbnailLoading() {
  return <div className="h-full w-full bg-white" />;
}
