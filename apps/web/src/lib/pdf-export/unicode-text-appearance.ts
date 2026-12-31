import { tabbedParts, tabbedWidth } from "../text-tabs";
import type { PDFDocument, PDFRef } from "pdf-lib";
import type { ExportText } from "./export-annotation";
import { textBoxPaddingYPx, textFont } from "@/lib/text-format";

const EMOJI_FALLBACK_FONTS =
  '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"';
const NODE_EXPORT_FONT_FAMILY = `"Helvetica Neue", Helvetica, Arial, ${EMOJI_FALLBACK_FONTS}, sans-serif`;

/** True when every character fits standard PDF WinAnsiEncoding (Type1 Helvetica). */
export function canEncodeWinAnsi(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0);
    if (code === undefined) return false;
    if (code === 0x0a || code === 0x0d) continue;
    const isAscii = code >= 0x20 && code <= 0x7e;
    const isLatin1 = code >= 0xa0 && code <= 0xff;
    if (!isAscii && !isLatin1) return false;
  }
  return true;
}

/** Returns the first grapheme cluster without splitting surrogate pairs or ZWJ emoji. */
export function firstGrapheme(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    for (const part of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(trimmed)) {
      return part.segment;
    }
  }
  return Array.from(trimmed)[0] ?? "";
}

function registerCanvasImage(
  doc: PDFDocument,
  paint: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
): PDFRef {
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

/** Match the browser font used by the Node label and notes appearances. */
export function createNodeTextMeasurer() {
  if (typeof OffscreenCanvas === "undefined") return null;
  const paint = new OffscreenCanvas(1, 1).getContext("2d");
  if (!paint) return null;
  return (text: string, size: number, bold: boolean) => {
    paint.font = `${bold ? "bold " : ""}${size}px ${NODE_EXPORT_FONT_FAMILY}`;
    return paint.measureText(text).width;
  };
}

/** Paints a multi-line Node label (title + optional location) with browser fonts so emoji and non-WinAnsi scripts render cleanly in PDFs. */
export function unicodeNodeLabelImage(
  doc: PDFDocument,
  params: {
    lines: readonly string[];
    widthPt: number;
    heightPt: number;
    titleFontPt: number;
    subFontPt: number;
    lineHeightPt: number;
    padX: number;
    padY: number;
    titleColor: string;
    subColor: string;
    titleBold?: boolean;
  },
): PDFRef | null {
  if (typeof OffscreenCanvas === "undefined") return null;
  const {
    lines,
    widthPt,
    heightPt,
    titleFontPt,
    subFontPt,
    lineHeightPt,
    padX,
    padY,
    titleColor,
    subColor,
    titleBold = true,
  } = params;
  const scale = Math.min(3, 2048 / Math.max(1, widthPt, heightPt));
  const width = Math.max(1, Math.ceil(widthPt * scale));
  const height = Math.max(1, Math.ceil(heightPt * scale));
  const canvas = new OffscreenCanvas(width, height);
  const paint = canvas.getContext("2d");
  if (!paint) return null;
  paint.scale(scale, scale);
  paint.textBaseline = "alphabetic";
  paint.textAlign = "left";
  for (let index = 0; index < lines.length; index++) {
    const size = index === 0 ? titleFontPt : subFontPt;
    paint.font = `${index === 0 && titleBold ? "bold " : ""}${size}px ${NODE_EXPORT_FONT_FAMILY}`;
    paint.fillStyle = index === 0 ? titleColor : subColor;
    const baselineY = padY + index * lineHeightPt + size * 0.88;
    paint.fillText(lines[index]!, padX, baselineY, Math.max(1, widthPt - padX * 2));
  }
  return registerCanvasImage(doc, paint, width, height);
}

/** Paints a centered Node pin glyph (e.g. an emoji) with browser fonts so color emoji render inside the exported pin circle. */
export function unicodePinBadgeImage(
  doc: PDFDocument,
  badge: string,
  boxPt: number,
  fontPt: number,
  ink = "#ffffff",
): PDFRef | null {
  if (typeof OffscreenCanvas === "undefined") return null;
  const scale = Math.min(4, 512 / Math.max(1, boxPt));
  const sizePx = Math.max(1, Math.ceil(boxPt * scale));
  const canvas = new OffscreenCanvas(sizePx, sizePx);
  const paint = canvas.getContext("2d");
  if (!paint) return null;
  paint.scale(scale, scale);
  paint.font = `bold ${fontPt}px ${NODE_EXPORT_FONT_FAMILY}`;
  paint.textAlign = "center";
  paint.textBaseline = "middle";
  paint.fillStyle = ink;
  paint.fillText(badge, boxPt / 2, boxPt / 2);
  return registerCanvasImage(doc, paint, sizePx, sizePx);
}

/** `pad` over and under the words, or none in a callout with its words in the middle, as on the page. */
export function verticalPad(a: ExportText, pad: number): number {
  return a.callout && textBoxPaddingYPx("callout", a.format) === 0 ? 0 : pad;
}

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
    `${textFont(f).css}, ${EMOJI_FALLBACK_FONTS}`,
  ]
    .filter(Boolean)
    .join(" ");
  paint.textBaseline = "top";
  paint.fillStyle = a.color;
  const available = Math.max(1, w - 2 * pad);
  const widthOf = (text: string) => tabbedWidth(text, (part) => paint.measureText(part).width);
  const lines: string[] = [];
  for (const paragraph of a.value.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.match(/\S+\s*|\s+/gu) ?? []) {
      if (line && widthOf(line + word.trimEnd()) > available) {
        lines.push(line.trimEnd());
        line = "";
      }
      for (const char of word) {
        if (line && widthOf(line + char) > available) {
          lines.push(line.trimEnd());
          line = "";
        }
        line += char;
      }
    }
    lines.push(line.trimEnd());
  }
  const step = size * (a.lineHeight ?? 1.25),
    padY = verticalPad(a, pad),
    slack = Math.max(0, h - padY * 2 - lines.length * step);
  let y =
    padY +
    // The letters sit in the middle of their line, as on the page.
    (a.lineHeight ? (step - size) / 2 : 0) +
    (f?.verticalAlign === "middle"
      ? slack / 2
      : f?.verticalAlign === "bottom"
        ? slack
        : 0);
  for (const line of lines) {
    const { parts, width: length } = tabbedParts(line, (part) => paint.measureText(part).width);
    const x =
      f?.textAlign === "center"
        ? (w - length) / 2
        : f?.textAlign === "right"
          ? w - pad - length
          : pad;
    for (const part of parts) paint.fillText(part.text, x + part.x, y);
    if (f?.underline) paint.fillRect(x, y + size, length, size / 16);
    if (f?.strike) paint.fillRect(x, y + size * 0.55, length, size / 16);
    y += step;
    if (y >= h) break;
  }
  return registerCanvasImage(doc, paint, width, height);
}
