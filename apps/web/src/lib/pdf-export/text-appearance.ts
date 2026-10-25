import {textBoxPaint} from '@/components/viewer/stroke-layer/text-box-paint';
import {textCloudStroke} from '@/components/viewer/stroke-layer/text-cloud-stroke';
import {shapePaintModel} from '@/components/viewer/stroke-layer/shape-render-model';
import {cloudCommandsToPathData} from '@/components/viewer/survey/utils/pdfAnnotationAppearance';
import {cloudStrokeBandRings} from '@/components/viewer/survey/utils/cloudAnnotationGeometry';
import {commandsForPath} from './shape-appearance';
import {
  StandardFonts,
  type PDFDocument,
  type PDFFont,
  type PDFRef,
} from "pdf-lib";
import type { AdapterContext } from "./adapters";
import type { ExportText } from "./export-annotation";
import {
  pctPointToPdfPoint,
  displaySizeForPage,
  type PctPoint,
} from "./coordinate-space";
import {
  annotationName,
  cssColorToRgbTriplet,
  cssPixelsToPdfPoints,
  registerAnnotationDict,
} from "./pdf-export-shared";
import { pdfNumberToken as n, strokePaddedPdfRect } from "./appearance-stream";
import { layoutFlattenedText, type SurveyTextFonts } from "./survey/textLayout";
import {
  pdfTextString,
  widthOfTextRunsAtSize,
} from "./survey/utils/pdfUnicodeText";
import { buildArrowheadRenderSpec } from "@/components/viewer/survey/utils/calloutArrowhead";

const standardFontCache = new WeakMap<PDFDocument, SurveyTextFonts>();
export function standardFonts(doc: PDFDocument): SurveyTextFonts {
  const cached = standardFontCache.get(doc);
  if (cached) return cached;
  const variants = {
    regular: StandardFonts.Helvetica,
    bold: StandardFonts.HelveticaBold,
    oblique: StandardFonts.HelveticaOblique,
    boldOblique: StandardFonts.HelveticaBoldOblique,
    timesRegular: StandardFonts.TimesRoman,
    timesBold: StandardFonts.TimesRomanBold,
    timesItalic: StandardFonts.TimesRomanItalic,
    timesBoldItalic: StandardFonts.TimesRomanBoldItalic,
    courierRegular: StandardFonts.Courier,
    courierBold: StandardFonts.CourierBold,
    courierOblique: StandardFonts.CourierOblique,
    courierBoldOblique: StandardFonts.CourierBoldOblique,
  };
  const fonts = Object.fromEntries(
    Object.entries(variants).map(([key, name]) => [
      key,
      doc.embedStandardFont(name),
    ]),
  ) as SurveyTextFonts;
  standardFontCache.set(doc, fonts);
  return fonts;
}
const xml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
// PDF.js passes /RC bytes directly to XML parsing, so keep its XML ASCII.
const xmlText = (value: string) =>
  xml(value)
    .replace(
      /[^\x00-\x7f]/gu,
      (char) => `&#x${char.codePointAt(0)!.toString(16)};`,
    )
    .replace(/\r\n|\r|\n/g, "<br/>");
type Point = { x: number; y: number };

export function writeTextAnnotation(
  annotation: ExportText,
  ctx: AdapterContext,
): PDFRef | null {
  if (
    !annotation.value.trim() ||
    annotation.widthPct <= 0 ||
    annotation.heightPct <= 0
  )
    return null;
  const display = displaySizeForPage(ctx.media, ctx.rotation);
  const factor = cssPixelsToPdfPoints(1, ctx.userUnit),
    cssWidth = display.widthPt / factor,
    cssHeight = display.heightPt / factor;
  const corners: PctPoint[] = annotation.corners ?? [
    { xPct: annotation.leftPct, yPct: annotation.topPct },
    { xPct: annotation.leftPct + annotation.widthPct, yPct: annotation.topPct },
    {
      xPct: annotation.leftPct + annotation.widthPct,
      yPct: annotation.topPct + annotation.heightPct,
    },
    {
      xPct: annotation.leftPct,
      yPct: annotation.topPct + annotation.heightPct,
    },
  ];
  if (corners.length !== 4) return null;
  const original = corners.map((p) =>
    pctPointToPdfPoint(p, ctx.media, ctx.rotation),
  );
  const origin = original[0]!,
    right = original[1]!,
    bottom = original[3]!;
  const width = Math.hypot(right.x - origin.x, right.y - origin.y) / factor,
    height = Math.hypot(bottom.x - origin.x, bottom.y - origin.y) / factor;
  if (!(width > 0 && height > 0)) return null;
  const vx = {
      x: (right.x - origin.x) / width,
      y: (right.y - origin.y) / width,
    },
    vy = { x: vx.y, y: -vx.x };
  const at = (x: number, y: number): Point => ({
    x: origin.x + vx.x * x + vy.x * y,
    y: origin.y + vx.y * x + vy.y * y,
  });
  const box = [at(0, 0), at(width, 0), at(width, height), at(0, height)];
  const leader = annotation.leader?.map((p) =>
    pctPointToPdfPoint(p, ctx.media, ctx.rotation),
  );
  const format = annotation.format ?? {},
    borderWidth = format.borderWidth ?? 2;
  const paint=textBoxPaint(format,annotation.color,annotation.callout,annotation.lineStyle);
  const cloudStroke=annotation.lineStyle==='cloud'?textCloudStroke(corners,format,annotation.color,annotation.opacity,annotation.callout):null;
  const cloud=cloudStroke?shapePaintModel(cloudStroke,cssWidth,cssHeight)?.cloud:null;
  const cloudToPdf=(x:number,y:number)=>pctPointToPdfPoint({xPct:x/cssWidth,yPct:y/cssHeight},ctx.media,ctx.rotation);
  const points = [...box, ...(leader ?? [])];
  if(cloud)commandsForPath(cloudCommandsToPathData(cloud.outline),(x,y)=>{const point=cloudToPdf(x,y);points.push(point);return point;});
  const rect = strokePaddedPdfRect(
    {
      x1: Math.min(...points.map((p) => p.x)),
      y1: Math.min(...points.map((p) => p.y)),
      x2: Math.max(...points.map((p) => p.x)),
      y2: Math.max(...points.map((p) => p.y)),
    },
    Math.max(12, borderWidth * 6) * factor,
    ctx.media,
  );
  const local = (p: Point) => `${n(p.x - rect.x1)} ${n(p.y - rect.y1)}`;
  const path = (vertices: Point[], close = false) =>
    vertices.map((p, index) => `${local(p)} ${index ? "l" : "m"}`).join("\n") +
    (close ? "\nh" : "");
  const color = cssColorToRgbTriplet(annotation.color),
    borderColor = cssColorToRgbTriplet(format.borderColor ?? annotation.color);
  const commands: string[] = ["q", "1 J", "1 j"];
  const dashValues = paint.dash?.map(value=>value*factor);
  const dash = dashValues ? `[${dashValues.map(n).join(" ")}] 0 d` : "[] 0 d";
  const graphicsStates = {
    Text: { Type: "ExtGState", CA: annotation.opacity, ca: annotation.opacity },
    Border: {
      Type: "ExtGState",
      CA: format.borderOpacity ?? annotation.opacity,
      ca: format.borderOpacity ?? annotation.opacity,
    },
    Fill: {
      Type: "ExtGState",
      CA: format.fillOpacity ?? 1,
      ca: format.fillOpacity ?? 1,
    },
  };
  if (annotation.callout) {
    commands.push(
      "/Border gs",
      `${borderColor.map(n).join(" ")} RG`,
      `${n(borderWidth * factor)} w`,
      dash,
    );
    if (leader?.length === 3 && annotation.leader) {
      const tip = annotation.leader[2]!,
        knee = annotation.leader[1]!;
      const tx = tip.xPct * cssWidth,
        ty = tip.yPct * cssHeight,
        angle = Math.atan2(
          (tip.yPct - knee.yPct) * cssHeight,
          (tip.xPct - knee.xPct) * cssWidth,
        );
      const style = format.arrowheadStyle ?? "solidTriangle";
      const shortened = [...leader];
      if (style === "solidTriangle" || style === "openTriangle")
        shortened[2] = pctPointToPdfPoint(
          {
            xPct:
              (tx - (Math.max(8, borderWidth * 3) / 3) * Math.cos(angle)) /
              cssWidth,
            yPct:
              (ty - (Math.max(8, borderWidth * 3) / 3) * Math.sin(angle)) /
              cssHeight,
          },
          ctx.media,
          ctx.rotation,
        );
      commands.push(path(shortened), "S", "[] 0 d");
      const head = buildArrowheadRenderSpec(
        style,
        tx,
        ty,
        (angle * 180) / Math.PI,
        format.borderColor ?? annotation.color,
        borderWidth,
      );
      const map = (x: number, y: number) =>
        pctPointToPdfPoint(
          { xPct: x / cssWidth, yPct: y / cssHeight },
          ctx.media,
          ctx.rotation,
        );
      const vertices = head.polygon ?? head.polyline;
      if (vertices?.points) {
        const transformed = String(vertices.points)
          .trim()
          .split(/\s+/)
          .map((pair) => pair.split(",").map(Number))
          .map(([x, y]) =>
            vertices.transform
              ? map(
                  tx + x! * Math.cos(angle) - y! * Math.sin(angle),
                  ty + x! * Math.sin(angle) + y! * Math.cos(angle),
                )
              : map(x!, y!),
          );
        commands.push(
          `${borderColor.map(n).join(" ")} rg`,
          `${n(Math.max(2, borderWidth) * factor)} w`,
          path(transformed, Boolean(head.polygon)),
          head.kind === "solidTriangle" ? "f" : "S",
        );
      } else if (head.line)
        commands.push(
          path([
            map(Number(head.line.x1), Number(head.line.y1)),
            map(Number(head.line.x2), Number(head.line.y2)),
          ]),
          "S",
        );
      else if (head.circle) {
        const centre = map(Number(head.circle.cx), Number(head.circle.cy)),
          r = Number(head.circle.r) * factor,
          k = 0.552284749831 * r;
        commands.push(
          `${n(centre.x + r - rect.x1)} ${n(centre.y - rect.y1)} m`,
          `${n(centre.x + r - rect.x1)} ${n(centre.y + k - rect.y1)} ${n(centre.x + k - rect.x1)} ${n(centre.y + r - rect.y1)} ${n(centre.x - rect.x1)} ${n(centre.y + r - rect.y1)} c`,
          `${n(centre.x - k - rect.x1)} ${n(centre.y + r - rect.y1)} ${n(centre.x - r - rect.x1)} ${n(centre.y + k - rect.y1)} ${n(centre.x - r - rect.x1)} ${n(centre.y - rect.y1)} c`,
          `${n(centre.x - r - rect.x1)} ${n(centre.y - k - rect.y1)} ${n(centre.x - k - rect.x1)} ${n(centre.y - r - rect.y1)} ${n(centre.x - rect.x1)} ${n(centre.y - r - rect.y1)} c`,
          `${n(centre.x + k - rect.x1)} ${n(centre.y - r - rect.y1)} ${n(centre.x + r - rect.x1)} ${n(centre.y - k - rect.y1)} ${n(centre.x + r - rect.x1)} ${n(centre.y - rect.y1)} c S`,
        );
      }
    }
  }
  if (!cloud && paint.fill)
    commands.push(
      "/Fill gs",
      `${cssColorToRgbTriplet(paint.fill).map(n).join(" ")} rg`,
      path(box, true),
      "f",
    );
  if(!cloud && paint.borderWidth > 0)commands.push(
    "/Border gs",
    `${borderColor.map(n).join(" ")} RG`,
    `${n(paint.borderWidth * factor)} w`,
    dash,
    path(box, true),
    "S",
  );
  if(cloud&&cloudStroke){
    const map=(x:number,y:number)=>{const point=cloudToPdf(x,y);return{x:point.x-rect.x1,y:point.y-rect.y1};};
    if(cloud.fill&&cloudStroke.shape?.fillColor!=='none'){
      commands.push('q','/Fill gs');
      const band=cloudStrokeBandRings({...cloud,strokeWidth:cloudStroke.widthPx});
      if(band){const boundary=`0 0 ${n(rect.x2-rect.x1)} ${n(rect.y2-rect.y1)} re`;const rings=band.rings.map(r=>commandsForPath(r.map((p,i)=>`${i?'L':'M'} ${p.x} ${p.y}`).join(' ')+' Z',map));if(band.mode==='union')commands.push(`${boundary}\n${rings.join('\n')}\nW* n`);else rings.forEach(r=>commands.push(`${boundary}\n${r}\nW* n`));}
      commands.push(`${cssColorToRgbTriplet(cloudStroke.shape!.fillColor!).map(n).join(' ')} rg`,commandsForPath(cloudCommandsToPathData(cloud.fill),map),'f','Q');
    }
    commands.push('/Border gs',`${borderColor.map(n).join(' ')} RG`,`${n(cloudStroke.widthPx*factor)} w`,'[] 0 d');
    cloud.outlineRuns.forEach(run=>commands.push(commandsForPath(cloudCommandsToPathData(run),map),'S'));
  }
  const fonts = ctx.textFonts ?? standardFonts(ctx.pdfDoc);
  const layout = layoutFlattenedText(
    {
      left: 0,
      top: 0,
      width,
      height,
      text: annotation.value,
      fontSize: annotation.fontSizePx,
      fontFamily: format.fontFamily ?? "Arial",
      bold: format.bold,
      italic: format.italic,
      underline: format.underline,
      strikethrough: format.strike,
      textAlign: format.textAlign ?? "left",
      verticalAlign:
        format.verticalAlign ?? (annotation.callout ? "middle" : "top"),
      lineHeight: annotation.callout ? 1 : 1.16,
    },
    fonts,
  );
  if (layout.droppedCodePoints.size)
    throw new Error("A PDF font could not represent part of this text.");
  const fontResources: Record<string, PDFRef> = {},
    fontNames = new Map<PDFFont, string>();
  const fontKey = (font: PDFFont) => {
    let key = fontNames.get(font);
    if (!key) {
      key = `F${fontNames.size + 1}`;
      fontNames.set(font, key);
      fontResources[key] = font.ref;
    }
    return key;
  };
  const defaultFont = fontKey(layout.font);
  const xObjects: Record<string, PDFRef> = {};
  commands.push(
    "/Text gs",
    `${color.map(n).join(" ")} rg`,
    `${color.map(n).join(" ")} RG`,
    "q",
    path(box, true),
    "W n",
  );
  for (const line of layout.lines) {
    let advance = 0;
    for (const run of line.runs) {
      const baseline = at(line.textX + advance, line.appBaseline);
      if (run.emojiImage) {
        const key = `I${Object.keys(xObjects).length + 1}`,
          side = annotation.fontSizePx * (run.emojiAdvanceEm ?? 1);
        xObjects[key] = run.emojiImage.ref;
        const corner = at(
          line.textX + advance,
          line.appBaseline + annotation.fontSizePx * 0.125,
        );
        commands.push(
          "q",
          `${n(vx.x * side)} ${n(vx.y * side)} ${n(-vy.x * side)} ${n(-vy.y * side)} ${local(corner)} cm`,
          `/${key} Do`,
          "Q",
        );
        advance += side;
      } else {
        commands.push(
          "BT",
          `/${fontKey(run.font)} ${n(annotation.fontSizePx * factor)} Tf`,
          `${n(vx.x / factor)} ${n(vx.y / factor)} ${n(-vy.x / factor)} ${n(-vy.y / factor)} ${local(baseline)} Tm`,
          `${run.font.encodeText(run.text).toString()} Tj`,
          "ET",
        );
        advance += widthOfTextRunsAtSize([run], annotation.fontSizePx);
      }
    }
    const decorate = (offset: number) =>
      commands.push(
        `${n(Math.max(0.5, annotation.fontSizePx / 14) * factor)} w`,
        path([
          at(line.textX, line.appBaseline + offset),
          at(line.textX + line.lineWidth, line.appBaseline + offset),
        ]),
        "S",
      );
    if (layout.wantsUnderline) decorate(annotation.fontSizePx * 0.12);
    if (layout.wantsLinethrough) decorate(-annotation.fontSizePx * 0.28);
  }
  commands.push("Q", "Q");
  const appearance = ctx.pdfDoc.context.register(
    ctx.pdfDoc.context.flateStream(commands.join("\n"), {
      Type: "XObject",
      Subtype: "Form",
      FormType: 1,
      BBox: [0, 0, rect.x2 - rect.x1, rect.y2 - rect.y1],
      Matrix: [1, 0, 0, 1, 0, 0],
      Resources: {
        Font: fontResources,
        ExtGState: graphicsStates,
        XObject: xObjects,
      },
    }),
  );
  const textBounds = {
    left: Math.min(...box.map((p) => p.x)),
    bottom: Math.min(...box.map((p) => p.y)),
    right: Math.max(...box.map((p) => p.x)),
    top: Math.max(...box.map((p) => p.y)),
  };
  const lineEndings: Record<string, string> = {
    none: "None",
    solidTriangle: "ClosedArrow",
    vShape: "OpenArrow",
    openCircle: "Circle",
    square: "Square",
    horizontalLine: "Butt",
    openTriangle: "OpenArrow",
    diamond: "Diamond",
    slash: "Slash",
  };
  return registerAnnotationDict(ctx.pdfDoc, {
    Type: "Annot",
    Subtype: "FreeText",
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    Contents: pdfTextString(annotation.value),
    DA: pdfTextString(
      `/${defaultFont} ${n(cssPixelsToPdfPoints(annotation.fontSizePx, ctx.userUnit))} Tf ${color.map(n).join(" ")} rg`,
    ),
    DR: { Font: fontResources },
    RC: pdfTextString(
      `<body xmlns="http://www.w3.org/1999/xhtml"><p style="font-family:${xml(format.fontFamily ?? "Arial")};font-size:${cssPixelsToPdfPoints(annotation.fontSizePx, ctx.userUnit)}pt;font-weight:${format.bold ? "bold" : "normal"};font-style:${format.italic ? "italic" : "normal"};text-align:${format.textAlign ?? "left"};color:${annotation.color};text-decoration:${[format.underline ? "underline" : "", format.strike ? "line-through" : ""].filter(Boolean).join(" ") || "none"}">${xmlText(annotation.value)}</p></body>`,
    ),
    C: borderColor,
    CA: annotation.opacity,
    Border: [0, 0, (cloudStroke?.widthPx ?? paint.borderWidth) * factor],
    BS: {W:(cloudStroke?.widthPx ?? paint.borderWidth)*factor,S:!cloud&&dashValues?'D':'S',...(!cloud&&dashValues?{D:dashValues}:{})},
    ...(paint.fill?{IC:cssColorToRgbTriplet(paint.fill)}:{}),
    ...(cloud?{BE:{S:'C',I:format.cloudIntensity??2}}:{}),
    Q: format.textAlign === "center" ? 1 : format.textAlign === "right" ? 2 : 0,
    RD: [
      textBounds.left - rect.x1,
      textBounds.bottom - rect.y1,
      rect.x2 - textBounds.right,
      rect.y2 - textBounds.top,
    ],
    ...(leader?.length === 3
      ? {
          IT: "FreeTextCallout",
          CL: [...leader].reverse().flatMap((p) => [p.x, p.y]),
          LE: lineEndings[format.arrowheadStyle ?? "solidTriangle"],
        }
      : {}),
    NM: pdfTextString(annotationName(annotation.id)),
    P: ctx.page.ref,
    F: 4,
    AP: { N: appearance },
  });
}
