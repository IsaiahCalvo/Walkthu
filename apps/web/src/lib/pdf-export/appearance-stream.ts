import { PDFName, type PDFDocument, type PDFRef } from "pdf-lib";
import type { MediaBoxSize } from "./coordinate-space";

export type PdfAnnotationRect = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

export function strokePaddedPdfRect(
  bounds: PdfAnnotationRect,
  strokeWidth: number,
  media: MediaBoxSize,
): PdfAnnotationRect {
  const padding = strokeWidth / 2;
  const minX = media.xPt ?? 0;
  const minY = media.yPt ?? 0;
  const maxX = minX + media.widthPt;
  const maxY = minY + media.heightPt;
  return {
    x1: Math.max(minX, bounds.x1 - padding),
    y1: Math.max(minY, bounds.y1 - padding),
    x2: Math.min(maxX, bounds.x2 + padding),
    y2: Math.min(maxY, bounds.y2 + padding),
  };
}

export function pdfNumberToken(value: number): string {
  if (!Number.isFinite(value)) throw new Error("Invalid PDF appearance number.");
  const normalized = Math.abs(value) < 1e-9 ? 0 : value;
  return normalized.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
}

export function ellipseAppearancePath(left: number, bottom: number, width: number, height: number) {
  const cx = left + width / 2;
  const cy = bottom + height / 2;
  const rx = width / 2;
  const ry = height / 2;
  const k = 0.552284749831;
  return [
    `${pdfNumberToken(cx + rx)} ${pdfNumberToken(cy)} m`,
    `${pdfNumberToken(cx + rx)} ${pdfNumberToken(cy + k * ry)} ${pdfNumberToken(cx + k * rx)} ${pdfNumberToken(cy + ry)} ${pdfNumberToken(cx)} ${pdfNumberToken(cy + ry)} c`,
    `${pdfNumberToken(cx - k * rx)} ${pdfNumberToken(cy + ry)} ${pdfNumberToken(cx - rx)} ${pdfNumberToken(cy + k * ry)} ${pdfNumberToken(cx - rx)} ${pdfNumberToken(cy)} c`,
    `${pdfNumberToken(cx - rx)} ${pdfNumberToken(cy - k * ry)} ${pdfNumberToken(cx - k * rx)} ${pdfNumberToken(cy - ry)} ${pdfNumberToken(cx)} ${pdfNumberToken(cy - ry)} c`,
    `${pdfNumberToken(cx + k * rx)} ${pdfNumberToken(cy - ry)} ${pdfNumberToken(cx + rx)} ${pdfNumberToken(cy - k * ry)} ${pdfNumberToken(cx + rx)} ${pdfNumberToken(cy)} c`,
    "h",
  ].join("\n");
}

export function registerNormalAppearance({
  pdfDoc,
  rect,
  opacity,
  fillOpacity,
  blendMode,
  commands,
}: {
  pdfDoc: PDFDocument;
  rect: PdfAnnotationRect;
  opacity: number;
  /** Opacity of fills (ca) when it differs from the lines' (CA). */
  fillOpacity?: number;
  /** PDF blend mode (/BM) on GS0, e.g. "Multiply" so highlights preserve underlying black plan lines. */
  blendMode?: "Multiply";
  commands: string;
}): PDFRef {
  const width = rect.x2 - rect.x1;
  const height = rect.y2 - rect.y1;
  if (!(width > 0) || !(height > 0)) {
    throw new Error("PDF annotation appearance bounds must be positive.");
  }
  const stream = pdfDoc.context.flateStream(`q\n/GS0 gs\n${commands}\nQ\n`, {
    Type: "XObject",
    Subtype: "Form",
    FormType: 1,
    BBox: [0, 0, width, height],
    Matrix: [1, 0, 0, 1, 0, 0],
    Resources: {
      ExtGState: {
        GS0: {
          Type: "ExtGState",
          CA: opacity,
          ca: fillOpacity ?? opacity,
          ...(blendMode ? { BM: PDFName.of(blendMode) } : {}),
        },
      },
    },
  });
  return pdfDoc.context.register(stream);
}
