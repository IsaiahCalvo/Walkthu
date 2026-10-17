import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { StrokePoint } from "./stroke-path";
import { strokeGeometryPoints } from "./geometry-eraser";
import { strokeInkPaddingPx, strokePointBounds } from "./use-eraser-drag";
import { eraserTouchesStroke } from "./eraser-hit";

const SVG_NS = "http://www.w3.org/2000/svg";

export function createErasePreview(svg: SVGSVGElement, mask: SVGGElement, maskId: string, annotations: AnnotationRecord[], width: number, height: number, radius: number, mode: "partial" | "entire") {
  const elements = new Map(Array.from(svg.querySelectorAll<SVGElement>("[data-annotation-id]")).map(el => [el.dataset.annotationId, el]));
  const targets = annotations.filter(a => !a.id.startsWith("optimistic-")).map(annotation => ({
    annotation,
    bounds: strokePointBounds(strokeGeometryPoints(annotation.stroke)),
    element: elements.get(annotation.id),
  }));
  let path: SVGPathElement | null = null;
  let chunkSize = 0;
  let d = "";
  let previous: StrokePoint | null = null;
  const touched = new Set<SVGElement>();
  return {
    append(point: StrokePoint) {
      const from = previous ?? point;
      for (const { annotation, bounds, element } of targets) {
        if (!bounds || !element) continue;
        if (touched.has(element)) continue;
        const pad = radius + strokeInkPaddingPx(annotation.stroke);
        if (bounds.right * width < Math.min(from.xPct, point.xPct) * width - pad ||
            bounds.left * width > Math.max(from.xPct, point.xPct) * width + pad ||
            bounds.bottom * height < Math.min(from.yPct, point.yPct) * height - pad ||
            bounds.top * height > Math.max(from.yPct, point.yPct) * height + pad) continue;
        if (!eraserTouchesStroke(annotation.stroke, [from, point], radius, width, height)) continue;
        if (mode === "entire" || annotation.stroke.shape || annotation.stroke.text) {
          element.style.visibility = "hidden";
        } else element.setAttribute("mask", `url(#${maskId})`);
        touched.add(element);
      }
      // Immutable completed chunks avoid reparsing the entire held gesture.
      if (!path || chunkSize >= 32) {
        path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "black");
        path.setAttribute("stroke-width", String(radius * 2));
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        mask.appendChild(path);
        d = `M ${from.xPct * width} ${from.yPct * height}`;
        chunkSize = 0;
      }
      d += ` L ${point.xPct * width + (previous ? 0 : 0.001)} ${point.yPct * height}`;
      path.setAttribute("d", d);
      chunkSize++;
      previous = point;
    },
    clear() {
      mask.replaceChildren();
      for (const element of touched) {
        element.removeAttribute("mask");
        element.style.removeProperty("visibility");
      }
    },
  };
}
