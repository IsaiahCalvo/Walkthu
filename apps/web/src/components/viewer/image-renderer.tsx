"use client";

import { PageUnavailable } from "./page-unavailable";
import { useState } from "react";
import type { FloorAssetFormat } from "@walkthrough/shared";
import { HeicRenderer } from "./heic-renderer";

type Props = {
  signedUrl: string;
  format: FloorAssetFormat;
  alt: string;
  /** The image's stored pixel size, when the upload recorded it. */
  width?: number | null;
  height?: number | null;
};

// The loading box's size when the upload recorded no image size. Mirrors
// the PDF shimmer; the real bitmap replaces it on `load`.
const SHIMMER_WIDTH_PX = 612;
const SHIMMER_HEIGHT_PX = 792;

/**
 * The loading box's size: the image's stored size when the upload recorded
 * one. The box is an empty <svg>, a replaced element like the <img>, so with
 * the same max-width it shrinks to a narrow viewer exactly as the bitmap
 * will. The viewer then fits the page once, on the first paint, and the Node
 * markers on it never move when the bitmap arrives (SUITE-RULES Motion: a
 * load never changes a thing's width, height or place).
 */
export function placeholderSize(width?: number | null, height?: number | null) {
  return width && height && width > 0 && height > 0
    ? { width, height }
    : { width: SHIMMER_WIDTH_PX, height: SHIMMER_HEIGHT_PX };
}

export function ImageRenderer({ signedUrl, format, alt, width, height }: Props) {
  switch (format) {
    case "png":
    case "jpeg":
    case "webp":
      return (
        <RasterImage
          signedUrl={signedUrl}
          format={format}
          alt={alt}
          width={width}
          height={height}
        />
      );
    case "heic":
      return <HeicRenderer signedUrl={signedUrl} alt={alt} />;
    case "pdf":
      throw new RangeError(
        "ImageRenderer received format=pdf — use PdfRenderer instead.",
      );
    default: {
      // Phase 1 anti-pattern: literal-union switch needs a runtime default arm.
      const _exhaustive: never = format;
      throw new RangeError(
        `Unsupported floor asset format: ${JSON.stringify(_exhaustive)}`,
      );
    }
  }
}

function RasterImage({
  signedUrl,
  format,
  alt,
  width,
  height,
}: {
  signedUrl: string;
  format: "png" | "jpeg" | "webp";
  alt: string;
  width?: number | null;
  height?: number | null;
}) {
  // Until the <img> raises its `load` event a still box holds the room
  // (Survey draws no fake page while a file opens, KAL-850); the viewer's thin
  // opening bar shows above it. When loaded, the <img> fades to 1 and the box goes.
  const [loaded, setLoaded] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  return (
    <div className="relative inline-block">
      {loaded ? null : (
        <svg
          data-testid="image-shimmer"
          data-opening-placeholder="true"
          aria-hidden="true"
          className="block h-auto max-w-full"
          {...placeholderSize(width, height)}
        />
      )}
      {/* Raw <img> is intentional: signed Supabase URLs are short-lived
          (24-hour TTL) and don't fit next/image's loader-cached pipeline. */}
      <img
        data-testid="image-renderer"
        data-format={format}
        src={signedUrl}
        alt={alt}
        onLoad={() => { setFailedUrl(null); setLoaded(true); }}
        onError={() => { setFailedUrl(signedUrl); setLoaded(false); }}
        className={`max-w-full bg-white shadow-lg ${
          loaded ? "" : "absolute inset-0 opacity-0"
        }`}
      />
      {failedUrl === signedUrl ? (
        <div className="absolute inset-x-0 top-0"><PageUnavailable /></div>
      ) : null}
    </div>
  );
}
