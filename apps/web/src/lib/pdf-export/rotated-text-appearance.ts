import {
  StandardFonts,
  layoutMultilineText,
  TextAlignment,
  type PDFDocument,
  type PDFFont,
} from "pdf-lib";
import type { AdapterContext } from "./adapters";
import type { ExportText } from "./export-annotation";
import { pctPointToPdfPoint } from "./coordinate-space";
import {
  cssPixelsToPdfPoints,
  cssColorToRgbTriplet,
} from "./pdf-export-shared";
import { pdfNumberToken as n } from "./appearance-stream";
import { unicodeTextImage } from "./unicode-text-appearance";
import { textBoxFrame } from "@/lib/text-format";

const fonts = new WeakMap<PDFDocument, Map<StandardFonts, PDFFont>>();
function getFont(annotation: ExportText, ctx: AdapterContext) {
  const f = annotation.format,
    index = (f?.bold ? 1 : 0) + (f?.italic ? 2 : 0);
  const names =
    f?.fontFamily === "Times"
      ? [
          StandardFonts.TimesRoman,
          StandardFonts.TimesRomanBold,
          StandardFonts.TimesRomanItalic,
          StandardFonts.TimesRomanBoldItalic,
        ]
      : f?.fontFamily === "Courier"
        ? [
            StandardFonts.Courier,
            StandardFonts.CourierBold,
            StandardFonts.CourierOblique,
            StandardFonts.CourierBoldOblique,
          ]
        : [
            StandardFonts.Helvetica,
            StandardFonts.HelveticaBold,
            StandardFonts.HelveticaOblique,
            StandardFonts.HelveticaBoldOblique,
          ];
  const cache = fonts.get(ctx.pdfDoc) ?? new Map<StandardFonts, PDFFont>();
  fonts.set(ctx.pdfDoc, cache);
  const name = names[index]!,
    font = cache.get(name) ?? ctx.pdfDoc.embedStandardFont(name);
  cache.set(name, font);
  return font;
}

export function rotatedTextAppearance(a: ExportText, ctx: AdapterContext) {
  const corners = a.corners?.map((p) =>
    pctPointToPdfPoint(p, ctx.media, ctx.rotation),
  );
  if (corners?.length !== 4) return null;
  const [tl, tr, , bl] = corners;
  const w = Math.hypot(tr!.x - tl!.x, tr!.y - tl!.y),
    h = Math.hypot(tl!.x - bl!.x, tl!.y - bl!.y);
  if (w <= 0 || h <= 0) return null;
  const x1 = Math.min(...corners.map((p) => p.x)),
    x2 = Math.max(...corners.map((p) => p.x));
  const y1 = Math.min(...corners.map((p) => p.y)),
    y2 = Math.max(...corners.map((p) => p.y));
  const matrix = [
    (tr!.x - tl!.x) / w,
    (tr!.y - tl!.y) / w,
    (tl!.x - bl!.x) / h,
    (tl!.y - bl!.y) / h,
    bl!.x - x1,
    bl!.y - y1,
  ];
  const font = getFont(a, ctx),
    fontSize = cssPixelsToPdfPoints(a.fontSizePx, ctx.userUnit),
    pad = cssPixelsToPdfPoints(2, ctx.userUnit);
  const format = a.format,
    alignment =
      format?.textAlign === "center"
        ? TextAlignment.Center
        : format?.textAlign === "right"
          ? TextAlignment.Right
          : TextAlignment.Left;
  const frame = textBoxFrame("text", a.color, format),
    commands = [
      `q ${matrix.map(n).join(" ")} cm`,
      `0 0 ${n(w)} ${n(h)} re W n`,
    ];
  if (frame.fill)
    commands.push(
      "/Fill gs",
      cssColorToRgbTriplet(frame.fill.color).map(n).join(" ") + " rg",
      `0 0 ${n(w)} ${n(h)} re f`,
    );
  if (frame.border)
    commands.push(
      "/Border gs",
      cssColorToRgbTriplet(frame.border.color).map(n).join(" ") + " RG",
      `${n(cssPixelsToPdfPoints(frame.border.widthPx, ctx.userUnit))} w 0 0 ${n(w)} ${n(h)} re S`,
    );
  const supported = new Set(font.getCharacterSet());
  const needBrowserFont = [...a.value].some(
    (char) =>
      char !== "\n" && char !== "\r" && !supported.has(char.codePointAt(0)!),
  );
  const image = needBrowserFont
    ? unicodeTextImage(ctx.pdfDoc, a, w, h, fontSize, pad)
    : null;
  if (image) {
    commands.push("/Text gs", `q ${n(w)} 0 0 ${n(h)} 0 0 cm /Glyphs Do Q`);
  } else {
    const layout = layoutMultilineText(a.value, {
      font,
      fontSize,
      alignment,
      bounds: {
        x: pad,
        y: pad,
        width: Math.max(1, w - 2 * pad),
        height: Math.max(1, h - 2 * pad),
      },
    });
    const spare = Math.max(
      0,
      h - 2 * pad - layout.lines.length * layout.lineHeight,
    );
    const dy =
      format?.verticalAlign === "middle"
        ? spare / 2
        : format?.verticalAlign === "bottom"
          ? spare
          : 0;
    const color = cssColorToRgbTriplet(a.color).map(n).join(" ");
    commands.push("/Text gs", color + " rg", color + " RG");
    for (const line of layout.lines) {
      const y = line.y - dy;
      commands.push(
        `BT /F0 ${n(fontSize)} Tf 1 0 0 1 ${n(line.x)} ${n(y)} Tm ${line.encoded.toString()} Tj ET`,
      );
      for (const enabled of [
        format?.underline ? -0.1 : null,
        format?.strike ? 0.3 : null,
      ]) {
        if (enabled === null) continue;
        commands.push(
          `${n(fontSize / 16)} w ${n(line.x)} ${n(y + fontSize * enabled)} m ${n(line.x + line.width)} ${n(y + fontSize * enabled)} l S`,
        );
      }
    }
  }
  commands.push("Q");
  const gs = (opacity: number) => ({
    Type: "ExtGState",
    ca: opacity,
    CA: opacity,
  });
  const ap = ctx.pdfDoc.context.flateStream(commands.join("\n"), {
    Type: "XObject",
    Subtype: "Form",
    BBox: [0, 0, x2 - x1, y2 - y1],
    Resources: {
      ...(image ? { XObject: { Glyphs: image } } : { Font: { F0: font.ref } }),
      ExtGState: {
        Text: gs(a.opacity),
        Fill: gs(frame.fill?.opacity ?? 1),
        Border: gs(frame.border?.opacity ?? 1),
      },
    },
  });
  return { Rect: [x1, y1, x2, y2], AP: { N: ctx.pdfDoc.context.register(ap) } };
}
