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
  // Plan 02-12 FIX 3 — show a shimmer placeholder until the <img> raises its
  // `load` event. The skeleton sits behind the <img> in a relative parent;
  // when loaded, the <img> opacity goes to 1 and we drop the shimmer node.
  const [loaded, setLoaded] = useState(false);

  return (
    <div className="relative inline-block">
      {loaded ? null : (
        <div
          data-testid="image-shimmer"
          className="animate-pulse rounded bg-[var(--bg-elev-1)]"
          style={{ width: SHIMMER_WIDTH_PX, height: SHIMMER_HEIGHT_PX }}
        />
      )}
      {/* Raw <img> is intentional: signed Supabase URLs are short-lived
          (24-hour TTL) and don't fit next/image's loader-cached pipeline. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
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
