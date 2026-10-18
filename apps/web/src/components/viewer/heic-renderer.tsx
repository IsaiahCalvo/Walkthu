"use client";

import { useEffect, useState } from "react";

type Props = { signedUrl: string; alt: string; onSize?:(size:{width:number;height:number})=>void };

export function HeicRenderer({ signedUrl, alt,onSize }: Props) {
  const [pngBlobUrl, setPngBlobUrl] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;
    let revokeUrl: string | null = null;

    async function decode() {
      try {
        const response = await fetch(signedUrl);
        if (!response.ok) {
          throw new Error(
            `Failed to fetch HEIC: ${response.status} ${response.statusText}`,
          );
        }
        const buffer = await response.arrayBuffer();

        // Lazy import — Turbopack/Webpack splits this into its own chunk.
        // Pitfall 5: this MUST be `await import()`, not a static `import` at top.
        const heicDecodeModule = await import("heic-decode");
        const decodeFn = heicDecodeModule.default;

        const decoded = await decodeFn({ buffer: new Uint8Array(buffer) });
        if (cancelled) return;

        const { width, height, data } = decoded;
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("OffscreenCanvas 2d context unavailable");

        const imageData = new ImageData(
          new Uint8ClampedArray(data),
          width,
          height,
        );
        ctx.putImageData(imageData, 0, 0);
        const blob = await canvas.convertToBlob({ type: "image/png" });
        if (cancelled) return;

        revokeUrl = URL.createObjectURL(blob);
        setPngBlobUrl(revokeUrl);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e : new Error(String(e)));
        }
      }
    }

    decode();

    return () => {
      cancelled = true;
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
    };
  }, [signedUrl]);

  if (error) {
    return (
      <div className="rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-3 text-[13px] text-[var(--text-primary)]">
        Couldn&rsquo;t decode HEIC{" · "}
        {error.message}
      </div>
    );
  }

  if (!pngBlobUrl) {
    // Plan 02-12 FIX 3 — shimmer placeholder while heic-decode chunks down +
    // the worker decodes the bitmap. Sized to mirror the PDF/image shimmers.
    return (
      <div
        data-testid="heic-shimmer"
        className="animate-pulse rounded bg-[var(--bg-elev-1)]"
        style={{ width: 612, height: 792 }}
      />
    );
  }

  // Raw <img> is intentional: blob: URLs don't round-trip through next/image
  // (it expects loader-resolvable paths). The Next lint warning here is
  // accepted; for HEIC, the decoded blob is the only valid src.
  return (
    // eslint-disable-next-line @next/next/no-img-element -- decoded HEIC previews are blob URLs.
    <img
      data-testid="heic-renderer"
      src={pngBlobUrl}
      alt={alt}
      onLoad={event=>onSize?.({width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight})}
      className="max-w-full bg-white shadow-lg"
    />
  );
}
