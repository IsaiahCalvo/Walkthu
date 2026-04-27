"use client";

import type { FloorAssetFormat } from "@walkthrough/shared";
import { HeicRenderer } from "./heic-renderer";

type Props = {
  signedUrl: string;
  format: FloorAssetFormat;
  alt: string;
};

export function ImageRenderer({ signedUrl, format, alt }: Props) {
  switch (format) {
    case "png":
    case "jpeg":
    case "webp":
      // Raw <img> is intentional: signed Supabase URLs are short-lived
      // (24-hour TTL) and don't fit next/image's loader-cached pipeline. The
      // Next lint warning here is accepted at the Phase 2 demo bar.
      return (
        <img
          data-testid="image-renderer"
          data-format={format}
          src={signedUrl}
          alt={alt}
          className="max-w-full bg-white shadow-lg"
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
