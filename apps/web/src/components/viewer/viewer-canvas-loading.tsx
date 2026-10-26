"use client";
import QuietLoading, { openingLabel } from "./survey/components/QuietLoading";

export function ViewerCanvasLoading({ name, inset = false }: { name?: string; inset?: boolean }) {
  return <div className={inset ? "pointer-events-none absolute inset-y-0 left-12 right-12" : "pointer-events-none absolute inset-0"} data-loading-canvas aria-busy="true">
    <QuietLoading label={name ? openingLabel(name) : undefined} style={undefined} />
  </div>;
}

