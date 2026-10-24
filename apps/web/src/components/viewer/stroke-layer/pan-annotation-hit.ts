import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { clientPointInSvg } from "../selection/stroke-transform-interaction";
import type { PdfImportedAnnotation } from "../pdf-imported-annotations";
import { importedAnnotationContainsPoint, importedAnnotationTakesPanText } from "../pdf-imported-annotation-pan-hit";
import { annotationContainsPoint } from "./eraser-hit";

type PageHits = { width: number; height: number; strokes: AnnotationStroke[] };
type ImportedPageHits = { width: number; height: number; userScale: number; annotations: PdfImportedAnnotation[] };
const importedPageHits = new WeakMap<SVGSVGElement, ImportedPageHits>();
const pageHits = new WeakMap<SVGSVGElement, PageHits>();

// Registered by the live saved-stroke renderer, including transform previews.
// DOM hit targets cannot resolve marks below the selectable PDF glyph layer.
export function registerPanAnnotationHits(svg: SVGSVGElement, source: PageHits) {
  pageHits.set(svg, source);
  return () => { if (pageHits.get(svg) === source) pageHits.delete(svg); };
}


export function registerImportedPanAnnotationHits(svg: SVGSVGElement, source: ImportedPageHits) {
  importedPageHits.set(svg, source);
  return () => { if (importedPageHits.get(svg) === source) importedPageHits.delete(svg); };
}

export function hasPanAnnotationAtPoint(viewport: HTMLElement, event: { clientX: number; clientY: number; target?: EventTarget | null }): boolean {
  if (event.target instanceof Element) {
    if (event.target.closest("[data-annotation-id], [data-node-id], [data-pin-id], [data-stroke-hit-segment], [data-no-pan]")) return true;
    const imported = event.target.closest<HTMLElement>("[data-pdf-imported-annotation-id]");
    if (imported && importedAnnotationTakesPanText({ subtype: imported.dataset.pdfImportedAnnotationSubtype ?? "" })) return true;
  }
  if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return false;
  for (const svg of viewport.querySelectorAll<SVGSVGElement>("[data-stroke-layer-page]")) {
    const source = pageHits.get(svg);
    if (!source) continue;
    const local = clientPointInSvg(svg, event.clientX, event.clientY);
    if (!local || local.x < 0 || local.y < 0 || local.x > source.width || local.y > source.height) continue;
    const point = { xPct: local.x / source.width, yPct: local.y / source.height };
    if (source.strokes.some(stroke => annotationContainsPoint(stroke, point, source.width, source.height))) return true;
  }
  for (const svg of viewport.querySelectorAll<SVGSVGElement>("[data-pan-imported-annotation-page]")) {
    const source = importedPageHits.get(svg);
    if (!source) continue;
    let local;
    if (svg.getScreenCTM?.()) local = clientPointInSvg(svg, event.clientX, event.clientY);
    else {
      const rect = svg.getBoundingClientRect();
      local = rect.width > 0 && rect.height > 0 ? { x: (event.clientX - rect.left) * source.width / rect.width, y: (event.clientY - rect.top) * source.height / rect.height } : null;
    }
    if (!local || local.x < 0 || local.y < 0 || local.x > source.width || local.y > source.height) continue;
    if (source.annotations.some(annotation => importedAnnotationContainsPoint(annotation, local!, source.userScale))) return true;
  }
  return false;
}
