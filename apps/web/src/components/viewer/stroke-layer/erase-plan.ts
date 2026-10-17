import type { AnnotationRecord } from "@/lib/walkthroughs";
import { eraseStrokeGeometry } from "./geometry-eraser";
import type { StrokePoint } from "./stroke-path";
import { strokeInkPaddingPx, strokeIntersectsEraserBounds, strokePointBounds } from "./use-eraser-drag";
import type { SavedStrokeMutation } from "./use-stroke-annotation-actions";
import { eraserTouchesStroke } from "./eraser-hit";

export type ErasePlanInput = {
  annotations: AnnotationRecord[];
  points: StrokePoint[];
  pageWidth: number;
  pageHeight: number;
  radius: number;
  screenToPageScale: number;
  mode: "partial" | "entire";
};
export type ErasePlan = { ok: true; changes: SavedStrokeMutation[] } | { ok: false };

// Survey separates the immediate pixel preview from its once-per-gesture plan.
// Keep clipping off the pointer thread and retain Walkthu's atomic save contract.
export function planErase(input: ErasePlanInput): ErasePlan {
  const bounds = strokePointBounds(input.points);
  if (!bounds) return { ok: false };
  const changes: SavedStrokeMutation[] = [];
  for (const annotation of input.annotations) {
    if (annotation.id.startsWith("optimistic-")) continue;
    const padding = (input.radius + strokeInkPaddingPx(annotation.stroke)) * input.screenToPageScale;
    if (!strokeIntersectsEraserBounds(annotation.stroke, bounds, padding / input.pageWidth, padding / input.pageHeight)) continue;
    // Survey cuts only pen/highlighter ink. Shapes and text are atomic even
    // when the partial eraser is selected; whole mode swipes over all ink.
    if (input.mode === "entire" || annotation.stroke.shape || annotation.stroke.text) {
      if (eraserTouchesStroke(annotation.stroke, input.points, input.radius, input.pageWidth, input.pageHeight)) changes.push({ annotation, stroke: null });
      if (changes.length > 50) return { ok: false };
      continue;
    }
    const result = eraseStrokeGeometry({
      stroke: annotation.stroke,
      eraserPoints: input.points,
      pageWidth: input.pageWidth,
      pageHeight: input.pageHeight,
      eraserRadiusPx: input.radius,
      screenToPageScale: input.screenToPageScale,
    });
    if (result.kind === "rejected") return { ok: false };
    if (result.kind === "unchanged") continue;
    changes.push({ annotation, stroke: result.kind === "deleted" ? null : result.geometry });
    if (changes.length > 50) return { ok: false };
  }
  return { ok: true, changes };
}
