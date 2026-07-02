"use client";

import { useEffect, useRef, type CSSProperties } from "react";

type DataAttributes = {
  [key: `data-${string}`]: string | number | boolean | undefined;
};

// Adopts a pre-rendered raster canvas into the page overlay stack. The canvas
// node is appended directly (no toBlob → objectURL → <img> decode round-trip);
// it arrives pre-styled (stylePdfRasterCanvasForOverlay) to stretch to the host
// box exactly like the previous <img> path. The host div carries the data-*
// markers so existing selectors keep matching.
export function PdfRasterCanvasHost({
  canvas,
  style,
  ...dataAttributes
}: {
  canvas: HTMLCanvasElement;
  style: CSSProperties;
} & DataAttributes) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.appendChild(canvas);
    return () => {
      if (canvas.parentNode === host) host.removeChild(canvas);
    };
  }, [canvas]);

  return (
    <div ref={hostRef} aria-hidden="true" style={style} {...dataAttributes} />
  );
}
