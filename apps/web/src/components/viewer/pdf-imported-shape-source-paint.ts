import { importedStyleForDash } from "@/lib/imported-shape-line-style";
import type { ImportedPdfAnnotationStyle } from "@/lib/imported-pdf-annotation-edit-contract";
import type { LineEnds } from "@/lib/imported-mark-shape";
export const paintKeys = [
  "color",
  "widthPx",
  "opacity",
  "fillColor",
  "fillOpacity",
  "lineStyle",
] as const;
export type BoxPaint = Required<
  Pick<ImportedPdfAnnotationStyle, (typeof paintKeys)[number]>
> & {
  /** The two ends of an open line. */
  ends?: LineEnds;
};

export function rgbHex(rgb: ArrayLike<number>) {
  return (
    "#" +
    Array.from({ length: 3 }, (_, i) =>
      Math.max(0, Math.min(255, Math.round(rgb[i] ?? 0)))
        .toString(16)
        .padStart(2, "0"),
    ).join("")
  );
}

/** The public PDF.js operator list exposes the shape's actual border
 * colour, opacity and dash pattern. The isolated centre pixel distinguishes a
 * transparent interior from a PDF fill, including when /IC is absent. */
export function readOriginalBoxPaint(
  ops: { fnArray: number[]; argsArray: unknown[] },
  start: number,
  end: number,
  center?: ArrayLike<number>,
): Partial<BoxPaint> {
  const paint: Partial<BoxPaint> = {};
  let cloud = false;
  for (let i = start + 1; i < end; i++) {
    const args = ops.argsArray[i];
    if (!Array.isArray(args)) continue;
    const first = args[0];
    switch (ops.fnArray[i]) {
      case 6: // setDash
        if (Array.isArray(first))
          paint.lineStyle = importedStyleForDash(first);
        break;
      case 9: // setGState
        if (Array.isArray(first))
          for (const setting of first) {
            if (!Array.isArray(setting) || !Number.isFinite(setting[1]))
              continue;
            if (setting[0] === "CA") paint.opacity = setting[1];
            if (setting[0] === "ca") paint.fillOpacity = setting[1];
          }
        break;
      case 58: // setStrokeRGBColor
        if (typeof first === "string" && /^#[0-9a-f]{6}$/i.test(first))
          paint.color = first;
        break;
      case 69: // beginMarkedContent
        if (first === "WalkthruCloud" || first?.name === "WalkthruCloud")
          cloud = true;
        break;
    }
  }
  if (cloud) paint.lineStyle = "cloud";
  if (center) {
    paint.fillColor = center[3] ? rgbHex(center) : "none";
    if (center[3] && paint.fillOpacity === undefined)
      paint.fillOpacity = center[3] / 255;
  }
  return paint;
}
