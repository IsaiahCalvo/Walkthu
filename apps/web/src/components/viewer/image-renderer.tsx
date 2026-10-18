"use client";

import { useEffect,useRef,useState } from "react";
import type { FloorAssetFormat } from "@walkthrough/shared";
import { HeicRenderer } from "./heic-renderer";

type Props = {
  signedUrl: string;
  format: FloorAssetFormat;
  alt: string;
  onSize?: (size:{width:number;height:number})=>void;
};

// Plan 02-12 FIX 3 — sane default size for the loading shimmer when the
// image hasn't reported its naturalWidth yet. Mirrors the PDF shimmer
// dimensions for a consistent feel; real bitmap replaces it on `load`.
const SHIMMER_WIDTH_PX = 612;
const SHIMMER_HEIGHT_PX = 792;

export function ImageRenderer({ signedUrl, format, alt,onSize }: Props) {
  switch (format) {
    case "png":
    case "jpeg":
    case "webp":
      return <RasterImage signedUrl={signedUrl} format={format} alt={alt} onSize={onSize}/>;
    case "heic":
      return <HeicRenderer signedUrl={signedUrl} alt={alt} onSize={onSize}/>;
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
  onSize,
}: {
  signedUrl: string;
  format: "png" | "jpeg" | "webp";
  alt: string;
  onSize?:Props["onSize"];
}) {
  // Plan 02-12 FIX 3 — show a shimmer placeholder until the <img> raises its
  // `load` event. The skeleton sits behind the <img> in a relative parent;
  // when loaded, the <img> opacity goes to 1 and we drop the shimmer node.
  const [loaded, setLoaded] = useState(false);
  const imageRef=useRef<HTMLImageElement>(null);
  useEffect(()=>{
    let disposed=false;
    // A cached image can finish before React attaches its load listener.
    queueMicrotask(()=>{const image=imageRef.current;if(!disposed&&image?.complete&&image.naturalWidth>0){setLoaded(true);onSize?.({width:image.naturalWidth,height:image.naturalHeight});}});
    return()=>{disposed=true;};
  },[signedUrl,onSize]);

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
        ref={imageRef}
        data-testid="image-renderer"
        data-format={format}
        src={signedUrl}
        alt={alt}
        onLoad={event => {setLoaded(true);onSize?.({width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight});}}
        className={`max-w-full bg-white shadow-lg ${
          loaded ? "" : "absolute inset-0 opacity-0"
        }`}
      />
    </div>
  );
}
