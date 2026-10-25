export const TEXT_ALIGNMENTS = ["left", "center", "right", "justify"] as const;
export const TEXT_VERTICAL_ALIGNMENTS = ["top", "middle", "bottom"] as const;
export const CALLOUT_ARROWHEADS = [
  "none",
  "solidTriangle",
  "vShape",
  "openCircle",
  "square",
  "horizontalLine",
  "openTriangle",
  "diamond",
  "slash",
] as const;
export type AnnotationTextFormat = {
  fontFamily?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  textAlign?: (typeof TEXT_ALIGNMENTS)[number];
  verticalAlign?: (typeof TEXT_VERTICAL_ALIGNMENTS)[number];
  arrowheadStyle?: (typeof CALLOUT_ARROWHEADS)[number];
  borderColor?: string;
  borderWidth?: number;
  borderOpacity?: number;
  fillColor?: string;
  fillOpacity?: number;
  cloudIntensity?: number;
};

const BOOLEAN_FIELDS = ["bold", "italic", "underline", "strike"] as const;
const COLOR_FIELDS = ["borderColor", "fillColor"] as const;
const OPACITY_FIELDS = ["borderOpacity", "fillOpacity"] as const;
const KEYS = new Set<string>([
  "cloudIntensity",
  "fontFamily",
  ...BOOLEAN_FIELDS,
  "textAlign",
  "verticalAlign",
  "arrowheadStyle",
  ...COLOR_FIELDS,
  ...OPACITY_FIELDS,
  "borderWidth",
]);
const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function validTextFormat(value: unknown): value is AnnotationTextFormat {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const format = value as Record<string, unknown>;
  if (format.cloudIntensity !== undefined && !(typeof format.cloudIntensity === "number" && Number.isFinite(format.cloudIntensity) && format.cloudIntensity >= 1 && format.cloudIntensity <= 20)) return false;
  if (Object.keys(format).some((key) => !KEYS.has(key))) return false;
  if (
    format.fontFamily !== undefined &&
    (typeof format.fontFamily !== "string" ||
      !/^[a-zA-Z0-9 -]{1,64}$/.test(format.fontFamily))
  )
    return false;
  if (
    BOOLEAN_FIELDS.some(
      (key) => format[key] !== undefined && typeof format[key] !== "boolean",
    )
  )
    return false;
  if (
    format.textAlign !== undefined &&
    !TEXT_ALIGNMENTS.includes(
      format.textAlign as (typeof TEXT_ALIGNMENTS)[number],
    )
  )
    return false;
  if (
    format.verticalAlign !== undefined &&
    !TEXT_VERTICAL_ALIGNMENTS.includes(
      format.verticalAlign as (typeof TEXT_VERTICAL_ALIGNMENTS)[number],
    )
  )
    return false;
  if (
    format.arrowheadStyle !== undefined &&
    !CALLOUT_ARROWHEADS.includes(
      format.arrowheadStyle as (typeof CALLOUT_ARROWHEADS)[number],
    )
  )
    return false;
  if (
    COLOR_FIELDS.some(
      (key) =>
        format[key] !== undefined &&
        !(key === "fillColor" && format[key] === "transparent") &&
        (typeof format[key] !== "string" || !COLOR.test(format[key] as string)),
    )
  )
    return false;
  if (
    OPACITY_FIELDS.some(
      (key) =>
        format[key] !== undefined &&
        (typeof format[key] !== "number" ||
          !Number.isFinite(format[key]) ||
          Number(format[key]) < 0 ||
          Number(format[key]) > 1),
    )
  )
    return false;
  return (
    format.borderWidth === undefined ||
    (typeof format.borderWidth === "number" &&
      Number.isFinite(format.borderWidth) &&
      format.borderWidth >= 1 &&
      format.borderWidth <= 200)
  );
}

export type AnnotationText = {
  kind: "text" | "callout";
  value: string;
  fontSizePx: number;
  format?: AnnotationTextFormat;
};
