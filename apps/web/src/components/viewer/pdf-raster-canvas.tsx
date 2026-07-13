"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";

type DataAttributes = {
  [key: `data-${string}`]: string | number | boolean | undefined;
};

// Adopt the pre-rendered canvas before paint. The host retains the existing
// overlay geometry and data-attribute contract without a PNG encode/decode.
export function PdfRasterCanvasHost({
  canvas,
  style,
  ...dataAttributes
}: {
  canvas: HTMLCanvasElement;
  style: CSSProperties;
} & DataAttributes) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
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
