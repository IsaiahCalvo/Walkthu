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
      // eslint-disable-next-line @next/next/no-img-element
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
