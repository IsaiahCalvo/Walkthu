import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  fittedTextBoxHeight,
  measureTextLayoutHeight,
  refitCalloutToText,
  type TextMeasure,
  type SurveyCalloutTextBox,
} from "../survey/utils/selectedTextSizing";
import {
  textBoxFromStroke,
  textBoxPoints,
  fitTextBoxHeight,
} from "./text-box-geometry";
import { calloutLeader, calloutSegments } from "./callout-geometry";

export function refitTextStroke(
  stroke: AnnotationStroke,
  before: AnnotationStroke,
  width: number,
  height: number,
  measure: TextMeasure = measureTextLayoutHeight,
): AnnotationStroke {
  if (!(width > 0 && height > 0)) return stroke;
  const text = stroke.text,
    prior = before.text,
    box = textBoxFromStroke(stroke, width, height);
  if (!text || !prior || !box) return stroke;
  const format = text.format ?? {},
    old = prior.format ?? {};
  if (
    text.fontSizePx === prior.fontSizePx &&
    (format.fontFamily ?? "Arial") === (old.fontFamily ?? "Arial") &&
    Boolean(format.bold) === Boolean(old.bold) &&
    Boolean(format.italic) === Boolean(old.italic)
  )
    return stroke;
  const font = {
    fontSize: text.fontSizePx,
    fontFamily: format.fontFamily ?? "Arial",
    fontWeight: format.bold ? "bold" : "normal",
    fontStyle: format.italic ? "italic" : "normal",
    lineHeight: text.kind === "callout" ? 1.13 : 1.16 * 1.13,
  };
  let nextBox = { ...box };
  const leader = calloutLeader(stroke);
  if (text.kind === "callout" && box.angle === 0 && leader) {
    const callout: SurveyCalloutTextBox = {
      text: text.value,
      textBoxPosition: { x: box.x / width, y: box.y / height },
      textBoxWidth: box.width / width,
      textBoxHeight: box.height / height,
      knee: { x: leader.knee.xPct, y: leader.knee.yPct },
      arrowTip: { x: leader.tip.xPct, y: leader.tip.yPct },
      style: {
        fontSize: text.fontSizePx,
        fontFamily: font.fontFamily,
        bold: format.bold,
        italic: format.italic,
      },
    };
    const fitted = refitCalloutToText(callout, { width, height }, measure, {
      before: {
        ...callout,
        style: { ...callout.style, fontSize: prior.fontSizePx },
      },
    });
    nextBox = {
      ...box,
      x: fitted.textBoxPosition.x * width,
      y: fitted.textBoxPosition.y * height,
      width: Math.min(width, fitted.textBoxWidth * width),
      height: Math.min(height, fitted.textBoxHeight * height),
    };
    nextBox.x = Math.max(0, Math.min(width - nextBox.width, nextBox.x));
    nextBox.y = Math.max(0, Math.min(height - nextBox.height, nextBox.y));
  } else {
    const needed = fittedTextBoxHeight({
      text: text.value,
      width: box.width,
      height: box.height,
      padY: text.kind === "callout" ? 0 : 6,
      font,
      measure,
    });
    if (needed !== null)
      nextBox.height = fitTextBoxHeight(box, needed, width, height);
  }
  const segments = calloutSegments(nextBox, leader, width, height);
  const points = segments[0] ?? textBoxPoints(nextBox, width, height);
  return { ...stroke, points, geometry: { type: "centerline", segments } };
}
