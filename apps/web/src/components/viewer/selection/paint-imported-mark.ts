import { importedPathKind } from "@/lib/imported-mark-shape";
import { importedDashArray } from "@/lib/imported-shape-line-style";
import { dashCap } from "@/lib/line-dash";
import type { PdfImportedAnnotation } from "../pdf-imported-annotations";
import type { BoxPaint } from "../pdf-imported-shape-source-paint";
import { importedPaintPaths } from "./imported-mark-paint";

/** Runs `draw` with the mark's own top left corner at 0,0 and its turn undone. */
export function atImportedMark(ctx: CanvasRenderingContext2D, mark: PdfImportedAnnotation, draw: () => void) {
  ctx.save();
  ctx.translate(mark.left + mark.width / 2, mark.top + mark.height / 2);
  ctx.rotate((mark.rotation * Math.PI) / 180);
  ctx.translate(-mark.width / 2, -mark.height / 2);
  draw();
  ctx.restore();
}

/** A PDF's mark drawn from its paint on a canvas, as the overlay draws it in SVG. */
export function paintImportedMark(ctx: CanvasRenderingContext2D, mark: PdfImportedAnnotation, paint: BoxPaint) {
  const paths = importedPaintPaths(mark, paint);
  atImportedMark(ctx, mark, () => {
    if (paint.fillColor !== "none") {
      ctx.fillStyle = paint.fillColor;
      ctx.globalAlpha = paint.fillOpacity;
      ctx.fill(new Path2D(paths.fill));
    }
    ctx.strokeStyle = paint.color;
    ctx.globalAlpha = paint.opacity;
    ctx.lineWidth = paths.strokeWidth;
    ctx.setLineDash(importedDashArray(paint.lineStyle, paths.strokeWidth, mark.metadata.viewportScale));
    const kind = importedPathKind(mark.subtype);
    if (kind) {
      ctx.lineJoin = "round";
      ctx.lineCap = dashCap(paint.lineStyle, kind === "polygon");
    }
    ctx.stroke(new Path2D(paths.outline));
    ctx.setLineDash([]);
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";
    if (paths.hatch) {
      ctx.lineWidth = paths.hatchWidth;
      ctx.stroke(new Path2D(paths.hatch));
      ctx.lineWidth = paths.strokeWidth;
    }
    if (paths.heads) ctx.stroke(new Path2D(paths.heads));
    if (paths.solid) {
      ctx.fillStyle = paint.color;
      ctx.fill(new Path2D(paths.solid));
    }
  });
}
