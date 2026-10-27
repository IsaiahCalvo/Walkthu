import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { StrokePoint } from "./stroke-path";
import { strokeGeometryPoints } from "./geometry-eraser";
import { strokeInkPaddingPx, strokePointBounds } from "./use-eraser-drag";
import { eraserTouchesStroke } from "./eraser-hit";
import { createEraserTrail } from "@walkthrough/shared";
import { svgScreenTransform } from "../svg-screen-transform";

const SVG_NS = "http://www.w3.org/2000/svg";

export function createErasePreview(svg: SVGSVGElement, mask: SVGGElement, maskId: string, annotations: AnnotationRecord[], width: number, height: number, radius: number, mode: "partial" | "entire") {
  // Saved marks can live in sibling SVG portals in the same page compositor.
  const page = svg.closest("[data-page-key]") ?? svg;
  const elements = new Map(Array.from(page.querySelectorAll<SVGElement>("[data-annotation-id]")).map(el => [el.dataset.annotationId, el]));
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
  const originalOpacity = new Map<SVGElement, string>();
  const trail = createEraserTrail(svg);
  return {
    append(point: StrokePoint) {
      const matrix = svgScreenTransform(svg);
      if (matrix) {
        const x = point.xPct * width, y = point.yPct * height;
        trail.append(matrix.a * x + matrix.c * y + matrix.e, matrix.b * x + matrix.d * y + matrix.f);
      }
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
          originalOpacity.set(element, element.style.opacity);
          element.style.opacity = String((Number(element.style.opacity || 1)) * .3);
        } else element.setAttribute("mask", `url(#${maskId})`);
        touched.add(element);
      }
      // Immutable completed chunks avoid reparsing the entire held gesture.
      if (!path || chunkSize >= 32) {
        path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "#4d4d4d");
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
      trail.clear();
      mask.replaceChildren();
      for (const element of touched) {
        element.removeAttribute("mask");
        if (originalOpacity.has(element)) element.style.opacity = originalOpacity.get(element)!;
      }
    },
  };
}
