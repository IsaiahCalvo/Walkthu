/**
 * Formatting on a text box or callout, stored as `stroke.text.format`.
 * The database accepts the same keys as Survey's text format (migration
 * 20261018004408). Walkthru writes only the style flags and alignment, and
 * drops the defaults (false, "left") so a plain box carries no format.
 */
export type TextAlign = "left" | "center" | "right" | "justify";
export type TextFormat = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  textAlign?: TextAlign;
  fontFamily?: string;
  verticalAlign?: "top" | "middle" | "bottom";
  arrowheadStyle?: string;
  borderColor?: string;
  fillColor?: string;
  borderOpacity?: number;
  fillOpacity?: number;
  borderWidth?: number;
};

export const TEXT_ALIGNS = ["left", "center", "right", "justify"] as const;
const FLAGS = ["bold", "italic", "underline", "strike"] as const;
const ARROWHEADS = [
  "none",
  "solidTriangle",
  "vShape",
  "openCircle",
  "square",
  "horizontalLine",
  "openTriangle",
  "diamond",
  "slash",
];
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * A plain copy of a valid format, or null when any key or value is one the
 * database would refuse.
 */
export function normalizeTextFormat(raw: unknown): TextFormat | null {
  if (!isRecord(raw)) return null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if ((FLAGS as readonly string[]).includes(key)) {
      if (typeof value !== "boolean") return null;
    } else if (key === "fontFamily") {
      if (typeof value !== "string" || !/^[a-zA-Z0-9 -]{1,64}$/.test(value)) return null;
    } else if (key === "textAlign") {
      if (!(TEXT_ALIGNS as readonly unknown[]).includes(value)) return null;
    } else if (key === "verticalAlign") {
      if (value !== "top" && value !== "middle" && value !== "bottom") return null;
    } else if (key === "arrowheadStyle") {
      if (typeof value !== "string" || !ARROWHEADS.includes(value)) return null;
    } else if (key === "borderColor" || key === "fillColor") {
      if (typeof value !== "string" || !(HEX.test(value) || (key === "fillColor" && value === "transparent"))) {
        return null;
      }
    } else if (key === "borderOpacity" || key === "fillOpacity") {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) return null;
    } else if (key === "borderWidth") {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 1 || value > 200) return null;
    } else {
      return null;
    }
    out[key] = value;
  }
  return out as TextFormat;
}

export type TextFormatPatch = Partial<Pick<TextFormat, (typeof FLAGS)[number] | "textAlign">>;

/** Applies a change and drops defaults; undefined when nothing is left. */
export function patchTextFormat(
  current: TextFormat | undefined,
  patch: TextFormatPatch,
): TextFormat | undefined {
  const next: Record<string, unknown> = { ...(current ?? {}) };
  for (const flag of FLAGS) {
    if (patch[flag] === undefined) continue;
    if (patch[flag]) next[flag] = true;
    else delete next[flag];
  }
  if (patch.textAlign !== undefined) {
    if (patch.textAlign === "left") delete next.textAlign;
    else if ((TEXT_ALIGNS as readonly string[]).includes(patch.textAlign)) next.textAlign = patch.textAlign;
  }
  for (const flag of FLAGS) if (next[flag] === false) delete next[flag];
  return Object.keys(next).length > 0 ? (next as TextFormat) : undefined;
}

/** CSS for the words in the viewer. */
export function textFormatStyle(format: TextFormat | undefined) {
  if (!format) return {};
  const lines = [format.underline ? "underline" : "", format.strike ? "line-through" : ""]
    .filter(Boolean)
    .join(" ");
  return {
    ...(format.bold ? { fontWeight: 700 } : {}),
    ...(format.italic ? { fontStyle: "italic" as const } : {}),
    ...(lines ? { textDecoration: lines } : {}),
    ...(format.textAlign ? { textAlign: format.textAlign } : {}),
  };
}
