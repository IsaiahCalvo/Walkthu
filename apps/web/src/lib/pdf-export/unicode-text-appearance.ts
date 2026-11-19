import type { PDFDocument } from "pdf-lib";
import type { ExportText } from "./export-annotation";
import { textFont } from "@/lib/text-format";

/** Standard PDF fonts cover WinAnsi. The worker paints other scripts with
 * the browser's fonts while the editable FreeText retains its Unicode text. */
export function unicodeTextImage(
  doc: PDFDocument,
  a: ExportText,
  w: number,
  h: number,
  size: number,
  pad: number,
) {
  const scale = Math.min(2, 2048 / Math.max(w, h));
  const width = Math.max(1, Math.ceil(w * scale)),
    height = Math.max(1, Math.ceil(h * scale));
  const canvas = new OffscreenCanvas(width, height);
  const paint = canvas.getContext("2d");
  if (!paint) throw new Error("Could not draw the rotated text in the PDF.");
  paint.scale(scale, scale);
  const f = a.format;
  paint.font = [
    f?.italic && "italic",
    f?.bold && "bold",
    size + "px",
    textFont(f).css,
  ]
    .filter(Boolean)
    .join(" ");
  paint.textBaseline = "top";
  paint.fillStyle = a.color;
  const available = Math.max(1, w - 2 * pad);
  const lines: string[] = [];
  for (const paragraph of a.value.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.match(/\S+\s*|\s+/gu) ?? []) {
      if (line && paint.measureText(line + word.trimEnd()).width > available) {
        lines.push(line.trimEnd());
        line = "";
      }
      for (const char of word) {
        if (line && paint.measureText(line + char).width > available) {
          lines.push(line.trimEnd());
          line = "";
        }
        line += char;
      }
    }
    lines.push(line.trimEnd());
  }
  const step = size * 1.25,
    slack = Math.max(0, h - pad * 2 - lines.length * step);
  let y =
    pad +
    (f?.verticalAlign === "middle"
      ? slack / 2
      : f?.verticalAlign === "bottom"
        ? slack
        : 0);
  for (const line of lines) {
    const length = paint.measureText(line).width;
    const x =
      f?.textAlign === "center"
        ? (w - length) / 2
        : f?.textAlign === "right"
          ? w - pad - length
          : pad;
    paint.fillText(line, x, y);
    if (f?.underline) paint.fillRect(x, y + size, length, size / 16);
    if (f?.strike) paint.fillRect(x, y + size * 0.55, length, size / 16);
    y += step;
    if (y >= h) break;
  }
  const data = paint.getImageData(0, 0, width, height).data,
    pixels = width * height;
  const rgb = new Uint8Array(pixels * 3),
    alpha = new Uint8Array(pixels);
  for (let i = 0; i < pixels; i++) {
    rgb[i * 3] = data[i * 4]!;
    rgb[i * 3 + 1] = data[i * 4 + 1]!;
    rgb[i * 3 + 2] = data[i * 4 + 2]!;
    alpha[i] = data[i * 4 + 3]!;
  }
  const common = {
    Type: "XObject",
    Subtype: "Image",
    Width: width,
    Height: height,
    BitsPerComponent: 8,
  };
  const mask = doc.context.register(
    doc.context.flateStream(alpha, { ...common, ColorSpace: "DeviceGray" }),
  );
  return doc.context.register(
    doc.context.flateStream(rgb, {
      ...common,
      ColorSpace: "DeviceRGB",
      SMask: mask,
    }),
  );
}
