"use client";

import { useState } from "react";
import type { FloorAssetFormat } from "@walkthrough/shared";
import { HeicRenderer } from "./heic-renderer";

type Props = {
  signedUrl: string;
  format: FloorAssetFormat;
  alt: string;
};

// Plan 02-12 FIX 3 — sane default size for the loading shimmer when the
// image hasn't reported its naturalWidth yet. Mirrors the PDF shimmer
// dimensions for a consistent feel; real bitmap replaces it on `load`.
const SHIMMER_WIDTH_PX = 612;
const SHIMMER_HEIGHT_PX = 792;

export function ImageRenderer({ signedUrl, format, alt }: Props) {
  switch (format) {
    case "png":
    case "jpeg":
    case "webp":
      return <RasterImage signedUrl={signedUrl} format={format} alt={alt} />;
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
}: {
  signedUrl: string;
  format: "png" | "jpeg" | "webp";
  alt: string;
}) {
  // Until the <img> raises its `load` event a still box holds the room
  // (Survey draws no fake page while a file opens, KAL-850); the viewer's thin
  // opening bar shows above it. When loaded, the <img> fades to 1 and the box goes.
  const [loaded, setLoaded] = useState(false);

  return (
    <div className="relative inline-block">
      {loaded ? null : (
        <div
          data-testid="image-shimmer"
          data-opening-placeholder="true"
          aria-hidden="true"
          style={{ width: SHIMMER_WIDTH_PX, height: SHIMMER_HEIGHT_PX }}
        />
      )}
      {/* Raw <img> is intentional: signed Supabase URLs are short-lived
          (24-hour TTL) and don't fit next/image's loader-cached pipeline. */}
      <img
        data-testid="image-renderer"
        data-format={format}
        src={signedUrl}
        alt={alt}
        onLoad={() => setLoaded(true)}
        className={`max-w-full bg-white shadow-lg ${
          loaded ? "" : "absolute inset-0 opacity-0"
        }`}
      />
    </div>
  );
}
