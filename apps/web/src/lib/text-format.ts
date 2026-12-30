import { STAMP_LINE_HEIGHT } from "./stamp-layout";

/**
 * Formatting on a text box or callout, stored as `stroke.text.format`.
 * The database accepts the same keys as Survey's text format (migration
 * 20261018004408). Walkthru writes the style flags, alignment, font, box fill
 * and box border, and drops the defaults (false, "left", Helvetica) so a
 * plain box carries no format.
 */
export type TextAlign = "left" | "center" | "right" | "justify";
export type TextLineStyle = "solid" | "dashed" | "dotted" | "longDash" | "dashDot" | "cloud";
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
  lineStyle?: TextLineStyle;
  cloudIntensity?: number;
};

export const TEXT_ALIGNS = ["left", "center", "right", "justify"] as const;
export const TEXT_LINE_STYLES = ["solid", "dashed", "dotted", "longDash", "dashDot", "cloud"] as const;
export const TEXT_FONT_SIZE_PRESETS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72] as const;
const FLAGS = ["bold", "italic", "underline", "strike"] as const;
const ARROWHEADS = [
  "none",
  "solidTriangle",
  "vShape",
  "rOpenArrow",
  "rClosedArrow",
  "openCircle",
  "square",
  "horizontalLine",
  "openTriangle",
  "diamond",
  "slash",
] as const;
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
      if (typeof value !== "string" || !(ARROWHEADS as readonly string[]).includes(value)) return null;
    } else if (key === "borderColor" || key === "fillColor") {
      if (typeof value !== "string" || !(HEX.test(value) || (key === "fillColor" && value === "transparent"))) {
        return null;
      }
    } else if (key === "borderOpacity" || key === "fillOpacity") {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) return null;
    } else if (key === "borderWidth") {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 1 || value > 200) return null;
    } else if (key === "lineStyle") {
      if (typeof value !== "string" || !(TEXT_LINE_STYLES as readonly string[]).includes(value)) return null;
    } else if (key === "cloudIntensity") {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 1 || value > 20) return null;
    } else {
      return null;
    }
    out[key] = value;
  }
  // One key order, whatever order they came in: the database hands the keys
  // back in its own order, and a saved box is compared as text (Walkthu #1158).
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1))) as TextFormat;
}

/** Survey's six text fonts, each mapped to a PDF standard font so export needs no files. */
export const TEXT_FONTS = [
  { value: "Arial", label: "Arial", css: "Arial, Helvetica, sans-serif", pdf: "Helv" },
  { value: "Helvetica", label: "Helvetica", css: "Helvetica, Arial, sans-serif", pdf: "Helv" },
  { value: "Times New Roman", label: "Times New Roman", css: '"Times New Roman", Times, serif', pdf: "TiRo" },
  { value: "Courier New", label: "Courier New", css: '"Courier New", Courier, monospace', pdf: "Cour" },
  { value: "Georgia", label: "Georgia", css: 'Georgia, "Times New Roman", serif', pdf: "TiRo" },
  { value: "Verdana", label: "Verdana", css: "Verdana, Arial, sans-serif", pdf: "Helv" },
] as const;
export type TextFont = (typeof TEXT_FONTS)[number]["value"];
export const DEFAULT_FONT: TextFont = "Helvetica";
const DEFAULT_FONT_ENTRY = TEXT_FONTS[1];
const LEGACY_FONT_ALIASES: Record<string, TextFont> = {
  Times: "Times New Roman",
  Courier: "Courier New",
};

/** One of the offered fonts; legacy names ("Times", "Courier") resolve to their full names, any other falls back to Helvetica. */
export function textFont(format: TextFormat | undefined) {
  const family = format?.fontFamily;
  const resolved = family ? (LEGACY_FONT_ALIASES[family] ?? family) : DEFAULT_FONT;
  return TEXT_FONTS.find((font) => font.value === resolved) ?? DEFAULT_FONT_ENTRY;
}

export const TEXT_BORDER_WIDTHS = [1, 2, 4] as const;

export type TextFormatPatch = Partial<
  Pick<
    TextFormat,
    (typeof FLAGS)[number] | "textAlign" | "verticalAlign" | "fontFamily" | "borderWidth" | "lineStyle"
  >
> & {
  /** A hex color, "transparent" for no fill, or null for the box's own default. */
  fillColor?: string | null;
  /** A hex color, "none" for no border, or null for the box's own default. */
  borderColor?: string | null;
  /** How solid the box's fill and border are, 0 to 1. */
  fillOpacity?: number;
  borderOpacity?: number;
  /** An arrowhead style string, or null to reset to the default. */
  arrowheadStyle?: string | null;
  /** Cloud arc intensity (1..20), or null to drop. */
  cloudIntensity?: number | null;
};

/** Applies a change and drops defaults (all but "top"); undefined when nothing is left. */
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
  if (patch.verticalAlign !== undefined) {
    // "top" is kept: a callout with no value means the middle in Survey and in the Callout tool's own style.
    if (["top", "middle", "bottom"].includes(patch.verticalAlign)) next.verticalAlign = patch.verticalAlign;
  }
  if (patch.fontFamily !== undefined) {
    const resolved = LEGACY_FONT_ALIASES[patch.fontFamily] ?? patch.fontFamily;
    if (resolved === DEFAULT_FONT) delete next.fontFamily;
    else if (TEXT_FONTS.some((font) => font.value === resolved)) next.fontFamily = resolved;
  }
  if (patch.arrowheadStyle !== undefined) {
    if (patch.arrowheadStyle === null) delete next.arrowheadStyle;
    else if ((ARROWHEADS as readonly string[]).includes(patch.arrowheadStyle)) {
      next.arrowheadStyle = patch.arrowheadStyle;
    }
  }
  if (patch.fillColor !== undefined) {
    if (patch.fillColor === null) {
      delete next.fillColor;
      delete next.fillOpacity;
    } else if (patch.fillColor === "transparent" || HEX.test(patch.fillColor)) {
      next.fillColor = patch.fillColor;
    }
  }
  if (patch.borderColor !== undefined) {
    // "No border" is stored as opacity 0, since the database takes only hex
    // border colors.
    if (patch.borderColor === null) {
      delete next.borderColor;
      delete next.borderOpacity;
    } else if (patch.borderColor === "none") {
      delete next.borderColor;
      next.borderOpacity = 0;
    } else if (HEX.test(patch.borderColor)) {
      next.borderColor = patch.borderColor;
      delete next.borderOpacity;
    }
  }
  for (const key of ["fillOpacity", "borderOpacity"] as const) {
    const value = patch[key];
    if (value === undefined || !Number.isFinite(value)) continue;
    if (value >= 1) delete next[key];
    else next[key] = Math.max(0, value);
  }
  if (patch.borderWidth !== undefined) {
    if (patch.borderWidth === 1) delete next.borderWidth;
    else if (Number.isFinite(patch.borderWidth) && patch.borderWidth >= 1 && patch.borderWidth <= 200) {
      next.borderWidth = patch.borderWidth;
    }
  }
  if (patch.lineStyle !== undefined) {
    if (patch.lineStyle === "solid") {
      delete next.lineStyle;
      delete next.cloudIntensity;
    } else if ((TEXT_LINE_STYLES as readonly string[]).includes(patch.lineStyle)) {
      next.lineStyle = patch.lineStyle;
      if (patch.lineStyle !== "cloud") delete next.cloudIntensity;
    }
  }
  if (patch.cloudIntensity !== undefined) {
    if (patch.cloudIntensity === null) {
      delete next.cloudIntensity;
    } else if (Number.isFinite(patch.cloudIntensity) && patch.cloudIntensity >= 1 && patch.cloudIntensity <= 20) {
      next.cloudIntensity = patch.cloudIntensity;
    }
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
    ...(format.fontFamily ? { fontFamily: textFont(format).css } : {}),
  };
}

/**
 * CSS variables for an element marked `data-mark-font`. The viewer forces its
 * own font on everything else, so drawn words take theirs from these.
 */
export function markFontVars(format: TextFormat | undefined, letterSpacingPx?: number) {
  return {
    "--mark-font": textFont(format).css,
    ...(letterSpacingPx ? { "--mark-letter-spacing": `${letterSpacingPx}px` } : {}),
  } as Record<string, string>;
}

/**
 * Places the words at the top, middle or bottom of their box (Survey's
 * vertical alignment). For the shown box only: an editor stays top-aligned.
 */
export function textVerticalStyle(format: TextFormat | undefined) {
  const align = format?.verticalAlign;
  if (align !== "middle" && align !== "bottom") return {};
  return {
    display: "flex",
    flexDirection: "column" as const,
    justifyContent: align === "middle" ? "center" : "flex-end",
  };
}

export type TextBoxFrame = {
  /** Null for no fill. */
  fill: { color: string; opacity: number } | null;
  /** Null for no border. */
  border: { color: string; opacity: number; widthPx: number } | null;
  /** The width the user picked: a callout's leader is drawn at it. */
  linePx: number;
};

/**
 * The box behind the words. A callout starts white with a thin border in the
 * mark's color; a plain text box starts bare. The format can change either.
 */
export function textBoxFrame(
  kind: "text" | "callout" | "stamp",
  markColor: string,
  format: TextFormat | undefined,
): TextBoxFrame {
  const callout = kind === "callout";
  const fillColor = format?.fillColor;
  const fill =
    fillColor === "transparent"
      ? null
      : fillColor
        ? { color: fillColor, opacity: format?.fillOpacity ?? 1 }
        : callout
          ? { color: "#ffffff", opacity: 0.92 }
          : null;
  const borderOpacity = format?.borderOpacity ?? 1;
  const borderColor = format?.borderColor ?? (callout ? markColor : undefined);
  const linePx = format?.borderWidth ?? 1;
  // Survey draws a callout's box lighter than its leader, never under 1 pt.
  const widthPx = callout ? Math.min(linePx, Math.max(4 / 3, linePx * 0.7)) : linePx;
  const border =
    borderOpacity > 0 && borderColor
      ? { color: borderColor, opacity: borderOpacity, widthPx }
      : null;
  return { fill, border, linePx };
}

/**
 * Words keep 6 pt clear of a border or a fill, as Survey's; bare words need no
 * room. A callout saved with no box colours of its own keeps its older 6px, so
 * its lines still break where they did.
 */
export function textBoxPaddingPx(kind: "text" | "callout" | "stamp", format?: TextFormat): number {
  if (kind === "callout") return format?.borderColor || format?.borderWidth ? 8 : 6;
  const { fill, border } = textBoxFrame(kind, "#000000", format);
  return fill || border ? 8 : 2;
}

/** The room over and under the words: none in a callout with its words in the middle, as Survey's. */
export function textBoxPaddingYPx(kind: "text" | "callout" | "stamp", format?: TextFormat): number {
  return kind === "callout" && format?.verticalAlign === "middle" ? 0 : textBoxPaddingPx(kind, format);
}

/** How far one line is from the next, times the font size. Survey's own steps. */
export function textLineHeight(kind: "text" | "callout" | "stamp"): number {
  return kind === "stamp" ? STAMP_LINE_HEIGHT : kind === "callout" ? 1.13 : 1.16 * 1.13;
}
