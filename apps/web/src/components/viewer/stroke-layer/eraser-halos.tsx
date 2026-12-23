"use client";

import { useLayoutEffect, useRef } from "react";
import { ERASER_HALO_EXTRA, buildEraserHalo } from "@/vendor/survey-viewer/src/utils/eraserLook";

/**
 * The marks a Full drag will take, each lit with its own outline until the
 * button comes up (Survey's eraserLook.js). `unit` is page px per point.
 */
export function EraserHalos({ ids, unit }: { ids: ReadonlySet<string>; unit: number }) {
  const layer = useRef<SVGGElement | null>(null);
  useLayoutEffect(() => {
    const group = layer.current;
    const page = group?.ownerSVGElement;
    if (!group || !page) return;
    group.replaceChildren();
    for (const mark of page.querySelectorAll("[data-annotation-id]")) {
      const id = mark.getAttribute("data-annotation-id")!;
      if (!ids.has(id) || group.contains(mark) || mark.parentElement?.closest("[data-annotation-id]")) continue;
      const halo = buildEraserHalo(mark, page);
      if (!halo) continue;
      for (const line of halo.querySelectorAll("[stroke-width]")) {
        const width = Number(line.getAttribute("stroke-width"));
        line.setAttribute("stroke-width", String(width + ERASER_HALO_EXTRA * (unit - 1)));
      }
      halo.setAttribute("data-eraser-halo", id);
      group.appendChild(halo);
    }
  }, [ids, unit]);
  return <g ref={layer} data-eraser-halos="" pointerEvents="none" />;
}
