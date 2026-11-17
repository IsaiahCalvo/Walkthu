/**
 * Formatting on a text box or callout, stored as `stroke.text.format`.
 * The database accepts the same keys as Survey's text format (migration
 * 20261018004408). Walkthru writes the style flags, alignment, font, box fill
 * and box border, and drops the defaults (false, "left", Helvetica) so a
 * plain box carries no format.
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

/** The fonts a box can use: the PDF standard fonts, so export needs no files. */
export const TEXT_FONTS = [
  { value: "Helvetica", label: "Helvetica", css: "Helvetica, Arial, sans-serif", pdf: "Helv" },
  { value: "Times", label: "Times New Roman", css: '"Times New Roman", Times, serif', pdf: "TiRo" },
  { value: "Courier", label: "Courier", css: '"Courier New", Courier, monospace', pdf: "Cour" },
] as const;
export type TextFont = (typeof TEXT_FONTS)[number]["value"];
const DEFAULT_FONT: TextFont = "Helvetica";

/** One of the offered fonts; any other stored name falls back to Helvetica. */
export function textFont(format: TextFormat | undefined) {
  return TEXT_FONTS.find((font) => font.value === format?.fontFamily) ?? TEXT_FONTS[0];
}

export const TEXT_BORDER_WIDTHS = [1, 2, 4] as const;

export type TextFormatPatch = Partial<
  Pick<TextFormat, (typeof FLAGS)[number] | "textAlign" | "verticalAlign" | "fontFamily" | "borderWidth">
> & {
  /** A hex color, "transparent" for no fill, or null for the box's own default. */
  fillColor?: string | null;
  /** A hex color, "none" for no border, or null for the box's own default. */
  borderColor?: string | null;
};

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
  if (patch.verticalAlign !== undefined) {
    if (patch.verticalAlign === "top") delete next.verticalAlign;
    else if (patch.verticalAlign === "middle" || patch.verticalAlign === "bottom") {
      next.verticalAlign = patch.verticalAlign;
    }
  }
  if (patch.fontFamily !== undefined) {
    if (patch.fontFamily === DEFAULT_FONT) delete next.fontFamily;
    else if (TEXT_FONTS.some((font) => font.value === patch.fontFamily)) next.fontFamily = patch.fontFamily;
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
  if (patch.borderWidth !== undefined) {
    if (patch.borderWidth === 1) delete next.borderWidth;
    else if (Number.isFinite(patch.borderWidth) && patch.borderWidth >= 1 && patch.borderWidth <= 200) {
      next.borderWidth = patch.borderWidth;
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
};

/**
 * The box behind the words. A callout starts white with a thin border in the
 * mark's color; a plain text box starts bare. The format can change either.
 */
export function textBoxFrame(
  kind: "text" | "callout",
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
  const border =
    borderOpacity > 0 && borderColor
      ? { color: borderColor, opacity: borderOpacity, widthPx: format?.borderWidth ?? 1 }
      : null;
  return { fill, border };
}
