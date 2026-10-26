import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import { scaledImportedAnnotationBox } from "./pdf-imported-annotation-overlay-model";
import { distanceToSegment, pointInPolygonRing } from "./stroke-layer/eraser-hit";
import { importedMarkPaintStroke } from "./selection/imported-mark-paint";

const textMarkupSubtypes = new Set(["highlight", "underline", "strikeout", "squiggly"]);

// Survey lets PDF word markup keep its own text selection. Other marks own
// the hover even when their overlay has pointer events off under Pan.
export function importedAnnotationTakesPanText(annotation: Pick<PdfImportedAnnotation, "subtype" | "hidden">) {
  return !annotation.hidden && !textMarkupSubtypes.has(annotation.subtype.toLowerCase());
}

export function importedAnnotationContainsPoint(annotation: PdfImportedAnnotation, point: { x: number; y: number }, userScale: number): boolean {
  if (!importedAnnotationTakesPanText(annotation)) return false;
  const box = scaledImportedAnnotationBox(annotation, userScale);
  const width = box.width / userScale, height = box.height / userScale;
  const left = box.left / userScale, top = box.top / userScale;
  const center = { x: left + width / 2, y: top + height / 2 };
  const radians = -annotation.rotation * Math.PI / 180, cos = Math.cos(radians), sin = Math.sin(radians);
  const dx = point.x - center.x, dy = point.y - center.y;
  const local = { x: dx * cos - dy * sin + width / 2, y: dx * sin + dy * cos + height / 2 };
  const sourceWidth = annotation.sourceBox?.width && annotation.sourceBox.width > 0 ? annotation.sourceBox.width : annotation.width;
  const sourceHeight = annotation.sourceBox?.height && annotation.sourceBox.height > 0 ? annotation.sourceBox.height : annotation.height;
  if (["square", "circle"].includes(annotation.subtype.toLowerCase())) {
    const stroke = importedMarkPaintStroke(annotation);
    if (!stroke) return false;
    const outline = stroke.points.map(point=>({x:point.xPct*width,y:point.yPct*height}));
    const fill=stroke.shape?.fillColor;
    if (fill && fill!=="none" && fill!=="transparent" && (stroke.shape?.fillOpacity??1)>0 && pointInPolygonRing(local,outline)) return true;
    const radius=Math.max(stroke.widthPx,1)/2;
    return outline.some((end,index)=>distanceToSegment(local,outline[Math.max(0,index-1)]!,end)<=radius);
  }
  const paths = annotation.geometryPaths ?? annotation.inkPaths;
  if (paths?.length && sourceWidth > 0 && sourceHeight > 0) {
    // Invert the same source-viewBox stretch as the visible imported SVG.
    // This also preserves stroke thickness after an uneven resize.
    const sourcePoint = { x: local.x * sourceWidth / width, y: local.y * sourceHeight / height };
    if (annotation.subtype.toLowerCase() === "polygon" && paths.some(path => pointInPolygonRing(sourcePoint, path))) return true;
    const radius = Math.max(annotation.metadata.borderWidth ?? 2, 1) / 2;
    return paths.some(path => path.some((end, index) => distanceToSegment(sourcePoint, path[Math.max(0, index - 1)]!, end) <= radius));
  }
  if (local.x < 0 || local.y < 0 || local.x > width || local.y > height) return false;
  if (annotation.subtype.toLowerCase() === "circle") {
    return ((local.x - width / 2) / (width / 2)) ** 2 + ((local.y - height / 2) / (height / 2)) ** 2 <= 1;
  }
  return true;
}
