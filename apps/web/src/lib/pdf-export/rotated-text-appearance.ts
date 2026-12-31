import {
  StandardFonts,
  TextAlignment,
  type PDFDocument,
  type PDFFont,
  type PDFRef,
} from "pdf-lib";
import type { AdapterContext } from "./adapters";
import type { ExportText } from "./export-annotation";
import { pctPointToPdfPoint } from "./coordinate-space";
import {
  cssPixelsToPdfPoints,
  cssColorToRgbTriplet,
} from "./pdf-export-shared";
import { pdfNumberToken as n } from "./appearance-stream";
import { unicodeTextImage, verticalPad } from "./unicode-text-appearance";
import { layoutMultilineTextFast } from "./multiline-text-layout";
import { linePieces } from "@/vendor/survey-viewer/src/utils/linePieces";
import { dashCap, lineDash } from "@/lib/line-dash";
import { textBoxFrame, textBoxPaddingPx, textFont } from "@/lib/text-format";
import {
  cloudCommands,
  cloudFillCommands,
  DEFAULT_CLOUD_INTENSITY,
} from "@/lib/markup-geometry/cloud";
import type { CloudCommand } from "@/vendor/survey-viewer/src/utils/pdfAnnotationAppearance.js";

const fonts = new WeakMap<PDFDocument, Map<StandardFonts, PDFFont>>();

export function getStandardTextFont(
  annotation: ExportText,
  ctx: AdapterContext,
): PDFFont {
  const f = annotation.format,
    index = (f?.bold ? 1 : 0) + (f?.italic ? 2 : 0);
  const pdfFamily = textFont(f).pdf;
  const names =
    pdfFamily === "TiRo"
      ? [
          StandardFonts.TimesRoman,
          StandardFonts.TimesRomanBold,
          StandardFonts.TimesRomanItalic,
          StandardFonts.TimesRomanBoldItalic,
        ]
      : pdfFamily === "Cour"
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

/** Signs no font draws: the layout breaks the line or moves on to a stop. */
const LAID_OUT = new Set(["\n", "\r", "\t"]);

function sanitizeForPdfFont(value: string, font: PDFFont): { safeValue: string; needBrowserFont: boolean } {
  const supported = new Set(font.getCharacterSet());
  const needBrowserFont = [...value].some(
    (char) => !LAID_OUT.has(char) && !supported.has(char.codePointAt(0)!),
  );
  const safeValue = needBrowserFont
    ? [...value]
        .map((char) =>
          LAID_OUT.has(char) || supported.has(char.codePointAt(0)!) ? char : "?",
        )
        .join("")
    : value;
  return { safeValue, needBrowserFont };
}

/**
 * Splits any single non-whitespace word wider than `availableWidth` across
 * lines so the line layout matches CSS `overflow-wrap: break-word`
 * instead of clipping a long unbroken token horizontally.
 */
function breakOverlongWordsForPdfFont(
  value: string,
  font: PDFFont,
  fontSize: number,
  availableWidth: number,
): string {
  const maxW = Math.max(1, availableWidth);
  return value
    .split(/\r?\n/)
    .map((paragraph) =>
      linePieces(paragraph)
        .map((part) => {
          const token = part.trimEnd();
          if (font.widthOfTextAtSize(token, fontSize) <= maxW) return part;
          const chunks: string[] = [];
          let piece = "";
          for (const ch of token) {
            if (piece.length > 0 && font.widthOfTextAtSize(piece + ch, fontSize) > maxW) {
              chunks.push(piece);
              piece = ch;
            } else {
              piece += ch;
            }
          }
          if (piece) chunks.push(piece);
          return chunks.join("\n") + part.slice(token.length);
        })
        .join(""),
    )
    .join("\n");
}

/**
 * Returns the minimum box height (in PDF points) needed so EVERY wrapped line
 * fits cleanly inside both our baked /AP stream and any viewer's /Contents
 * FreeText re-layout without clipping the last line or its descenders.
 */
export function measureFreeTextRequiredHeightPt(
  a: ExportText,
  font: PDFFont,
  boxW: number,
  fontSize: number,
  pad: number,
): number {
  const availableWidth = Math.max(1, boxW - 2 * pad);
  const { safeValue } = sanitizeForPdfFont(a.value, font);
  const prepared = breakOverlongWordsForPdfFont(safeValue, font, fontSize, availableWidth);
  const layout = layoutMultilineTextFast(prepared, {
    lineStep: a.lineHeight && a.lineHeight * fontSize,
    font,
    fontSize,
    alignment: TextAlignment.Left,
    bounds: {
      x: pad,
      y: pad,
      width: availableWidth,
      height: 100_000,
    },
  });
  const lineCount = Math.max(1, layout.lines.length);
  const fullGlyphHeight = font.heightAtSize(fontSize, { descender: true });
  const ascentHeight = font.heightAtSize(fontSize, { descender: false });
  const descenderPt = Math.max(fontSize * 0.25, fullGlyphHeight - ascentHeight);
  const padY = verticalPad(a, pad);
  if (a.lineHeight) {
    // Letters sit in the middle of a line this tall, so part of the room under them is in it.
    const under = layout.lineHeight / 2 - fontSize * 0.36;
    return lineCount * layout.lineHeight + Math.max(0, descenderPt - under) + 2 * padY;
  }
  const apRequired = lineCount * layout.lineHeight + descenderPt + 2 * pad;
  const viewerRequired = lineCount * (fontSize * 1.25) + 2 * pad + fontSize * 0.3;
  return Math.max(apRequired, viewerRequired);
}

export function layoutFreeTextCommands(
  a: ExportText,
  ctx: AdapterContext,
  font: PDFFont,
  w: number,
  h: number,
  fontSize: number,
  pad: number,
): { commands: string[]; image: PDFRef | null } {
  const format = a.format;
  const alignment =
    format?.textAlign === "center"
      ? TextAlignment.Center
      : format?.textAlign === "right"
        ? TextAlignment.Right
        : TextAlignment.Left;
  const { safeValue, needBrowserFont } = sanitizeForPdfFont(a.value, font);
  const image =
    needBrowserFont && typeof OffscreenCanvas !== "undefined"
      ? unicodeTextImage(ctx.pdfDoc, a, w, h, fontSize, pad)
      : null;
  if (image) {
    return {
      commands: ["/Text gs", `q ${n(w)} 0 0 ${n(h)} 0 0 cm /Glyphs Do Q`],
      image,
    };
  }
  const availableWidth = Math.max(1, w - 2 * pad);
  const padY = verticalPad(a, pad);
  const prepared = breakOverlongWordsForPdfFont(safeValue, font, fontSize, availableWidth);
  const layout = layoutMultilineTextFast(prepared, {
    lineStep: a.lineHeight && a.lineHeight * fontSize,
    font,
    fontSize,
    alignment,
    bounds: {
      x: pad,
      y: padY,
      width: availableWidth,
      height: Math.max(1, h - 2 * padY),
    },
  });
  const spare = Math.max(
    0,
    h - 2 * padY - layout.lines.length * layout.lineHeight,
  );
  const dy =
    format?.verticalAlign === "middle"
      ? spare / 2
      : format?.verticalAlign === "bottom"
        ? spare
        : 0;
  const color = cssColorToRgbTriplet(a.color).map(n).join(" ");
  const commands = ["/Text gs", color + " rg", color + " RG"];
  for (const line of layout.lines) {
    const y = line.y - dy;
    for (const part of line.parts) {
      commands.push(
        `BT /F0 ${n(fontSize)} Tf 1 0 0 1 ${n(part.x)} ${n(y)} Tm ${part.encoded.toString()} Tj ET`,
      );
    }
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
  return { commands, image: null };
}

function localCloudPath(commands: CloudCommand[], paint: string): string {
  return commands
    .map((command) =>
      command[0] === "M"
        ? `${n(command[1])} ${n(command[2])} m`
        : command[0] === "L"
          ? `${n(command[1])} ${n(command[2])} l`
          : command[0] === "C"
            ? `${n(command[1])} ${n(command[2])} ${n(command[3])} ${n(command[4])} ${n(command[5])} ${n(command[6])} c`
            : "h",
    )
    .concat(paint)
    .join("\n");
}

export function rotatedTextAppearance(a: ExportText, ctx: AdapterContext) {
  const rawCorners = a.corners?.map((p) =>
    pctPointToPdfPoint(p, ctx.media, ctx.rotation),
  );
  if (rawCorners?.length !== 4) return null;
  const [tl, tr, brRaw, blRaw] = rawCorners;
  const w = Math.hypot(tr!.x - tl!.x, tr!.y - tl!.y),
    rawH = Math.hypot(tl!.x - blRaw!.x, tl!.y - blRaw!.y);
  if (w <= 0 || rawH <= 0) return null;
  const font = getStandardTextFont(a, ctx),
    fontSize = cssPixelsToPdfPoints(a.fontSizePx, ctx.userUnit),
    pad = cssPixelsToPdfPoints(textBoxPaddingPx(a.callout ? "callout" : "text", a.format), ctx.userUnit);
  const requiredH = measureFreeTextRequiredHeightPt(a, font, w, fontSize, pad);
  const extraH = Math.max(0, requiredH - rawH);
  const downUx = (blRaw!.x - tl!.x) / rawH;
  const downUy = (blRaw!.y - tl!.y) / rawH;
  const bl = extraH > 0 ? { x: blRaw!.x + downUx * extraH, y: blRaw!.y + downUy * extraH } : blRaw!;
  const br = extraH > 0 ? { x: brRaw!.x + downUx * extraH, y: brRaw!.y + downUy * extraH } : brRaw!;
  const h = rawH + extraH;
  const corners = [tl!, tr!, br, bl];
  const x1 = Math.min(...corners.map((p) => p.x)),
    x2 = Math.max(...corners.map((p) => p.x));
  const y1 = Math.min(...corners.map((p) => p.y)),
    y2 = Math.max(...corners.map((p) => p.y));
  const matrix = [
    (tr!.x - tl!.x) / w,
    (tr!.y - tl!.y) / w,
    (tl!.x - bl.x) / h,
    (tl!.y - bl.y) / h,
    bl.x - x1,
    bl.y - y1,
  ];
  const format = a.format as
    | (NonNullable<ExportText["format"]> & { lineStyle?: string; cloudIntensity?: number })
    | undefined;
  const frame = textBoxFrame("text", a.color, format);
  const isCloud = format?.lineStyle === "cloud" && Boolean(frame.border);
  const cloudIntensity =
    typeof format?.cloudIntensity === "number" && Number.isFinite(format.cloudIntensity)
      ? Math.max(1, Math.min(20, format.cloudIntensity))
      : DEFAULT_CLOUD_INTENSITY;
  const borderWidth = frame.border
    ? cssPixelsToPdfPoints(frame.border.widthPx, ctx.userUnit)
    : 0;
  const localBoxCorners = [
    { x: 0, y: h },
    { x: w, y: h },
    { x: w, y: 0 },
    { x: 0, y: 0 },
  ];
  const cloudOutline = isCloud
    ? cloudCommands("rect", localBoxCorners, cloudIntensity, borderWidth, 1)
    : null;
  const cloudInterior =
    isCloud && frame.fill
      ? cloudFillCommands("rect", localBoxCorners, cloudIntensity, borderWidth, 1)
      : null;

  const commands = [`q ${matrix.map(n).join(" ")} cm`];
  if (!cloudOutline) {
    commands.push(`0 0 ${n(w)} ${n(h)} re W n`);
  }
  if (frame.fill) {
    commands.push(
      "/Fill gs",
      cssColorToRgbTriplet(frame.fill.color).map(n).join(" ") + " rg",
      cloudInterior ? localCloudPath(cloudInterior, "f") : `0 0 ${n(w)} ${n(h)} re f`,
    );
  }
  if (frame.border) {
    commands.push(
      "/Border gs",
      cssColorToRgbTriplet(frame.border.color).map(n).join(" ") + " RG",
      `${n(borderWidth)} w`,
      dashCap(format?.lineStyle, true) === "butt" ? "0 J 1 j" : "1 J 1 j",
      cloudOutline
        ? `[] 0 d\n${localCloudPath(cloudOutline, "S")}`
        : `[${lineDash(format?.lineStyle, borderWidth).map(n).join(" ")}] 0 d\n0 0 ${n(w)} ${n(h)} re S`,
    );
  }
  const { commands: textCommands, image } = layoutFreeTextCommands(
    a,
    ctx,
    font,
    w,
    h,
    fontSize,
    pad,
  );
  if (cloudOutline) {
    commands.push(`q 0 0 ${n(w)} ${n(h)} re W n`, ...textCommands, "Q");
  } else {
    commands.push(...textCommands);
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
