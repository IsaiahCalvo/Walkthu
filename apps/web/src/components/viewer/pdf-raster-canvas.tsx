"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";

type DataAttributes = {
  [key: `data-${string}`]: string | number | boolean | undefined;
};

// Adopt the pre-rendered canvas before paint. The host retains the existing
// overlay geometry and data-attribute contract without a PNG encode/decode.
export function PdfRasterCanvasHost({
  canvas,
  copy = false,
  style,
  ...dataAttributes
}: {
  canvas: HTMLCanvasElement;
  copy?: boolean;
  style: CSSProperties;
} & DataAttributes) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const node = copy ? canvas.cloneNode(false) as HTMLCanvasElement : canvas;
    if (copy) node.getContext("2d")?.drawImage(canvas, 0, 0);
    host.appendChild(node);
    return () => {
      if (node.parentNode === host) host.removeChild(node);
      if (copy) {
        node.width = 0;
        node.height = 0;
      }
    };
  }, [canvas, copy]);

  return (
    <div ref={hostRef} aria-hidden="true" style={style} {...dataAttributes} />
  );
}
