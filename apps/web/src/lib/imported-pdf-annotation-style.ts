import { ARROWHEAD_STYLES, type ArrowheadStyle } from "./annotation-mutation";
import { validMarkPoints } from "./imported-mark-points";
import { importedLineLabels, type ImportedLineStyle } from "./imported-shape-line-style";
import { isMarkNote, isMarkSubject } from "./mark-words";
import { isHatchPattern, type HatchPattern } from "./markup-geometry/hatch";
import { normalizeTextFormat, type TextFormat } from "./text-format";

type ImportedTextStyle = Pick<TextFormat, "fontFamily" | "bold" | "italic" | "underline" | "strike" | "textAlign" | "verticalAlign"> & {
  value?: string;
  fontSizePx?: number;
  color?: string;
};

export type ImportedPdfAnnotationStyle = {
  color?: string;
  fillColor?: string;
  widthPx?: number;
  opacity?: number;
  fillOpacity?: number;
  borderOpacity?: number;
  lineStyle?: ImportedLineStyle;
  cloudIntensity?: number;
  /** The far end of an open line, and its near end. */
  arrowheadStyle?: ArrowheadStyle;
  startArrowheadStyle?: ArrowheadStyle;
  /** The dragged points of a line, polyline or polygon (imported-mark-points.ts). */
  points?: number[];
  locked?: boolean;
  order?: number;
  text?: ImportedTextStyle;
  /** A line pattern over the fill, in the border's colour (markup-geometry/hatch.ts). */
  hatch?: HatchPattern | "none";
  /** Its own Subject and Note (mark-words.ts). */
  subject?: string;
  note?: string;
};

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const textFormatKeys = ["fontFamily", "bold", "italic", "underline", "strike", "textAlign", "verticalAlign"];
const isColor = (value: unknown) => typeof value === "string" && HEX.test(value);
const inRange = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

function isStyleRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function validImportedTextStyle(raw: unknown): raw is ImportedTextStyle {
  if (!isStyleRecord(raw)) return false;
  const { value, fontSizePx, color, ...format } = raw as ImportedTextStyle;
  return (value === undefined || (typeof value === "string" && !value.includes("\0") && Array.from(value).length <= 8192)) &&
    (fontSizePx === undefined || inRange(fontSizePx, 6, 200)) &&
    (color === undefined || isColor(color)) &&
    Object.keys(format).every((key) => textFormatKeys.includes(key)) && normalizeTextFormat(format) !== null;
}

/** The database stores the complete style in one JSONB value. Other imported
 * marks may already carry text or border settings that geometry edits retain. */
export function validImportedPdfAnnotationStyle(raw: unknown): raw is ImportedPdfAnnotationStyle {
  if (!isStyleRecord(raw)) return false;
  return Object.entries(raw).every(([key, value]) => {
    switch (key) {
      case "color": return isColor(value);
      case "fillColor": return value === "none" || isColor(value);
      case "fillOpacity":
      case "borderOpacity":
      case "opacity": return inRange(value, 0, 1);
      case "cloudIntensity": return inRange(value, 1, 20);
      case "widthPx": return inRange(value, Number.MIN_VALUE, 200);
      case "order": return inRange(value, -1e12, 1e12);
      case "lineStyle": return typeof value === "string" && Object.prototype.hasOwnProperty.call(importedLineLabels, value);
      case "arrowheadStyle":
      case "startArrowheadStyle": return (ARROWHEAD_STYLES as readonly unknown[]).includes(value);
      case "points": return validMarkPoints(value);
      case "locked": return typeof value === "boolean";
      case "text": return validImportedTextStyle(value);
      case "hatch": return value === "none" || isHatchPattern(value);
      case "subject": return isMarkSubject(value);
      case "note": return isMarkNote(value);
      default: return false;
    }
  });
}
