import { normalizeTextFormat, patchTextFormat, textFont, type TextFormat, type TextFormatPatch } from "../../../../web/src/lib/text-format";

// The words' look on a text box or callout, stored as `stroke.text.format`
// in the same keys the web writes (apps/web/src/lib/text-format.ts): bold,
// italic, underline, strike, textAlign, verticalAlign and fontFamily. A key
// at its default (false, "left", "top", Helvetica) is never stored.

export type TextStyle = Pick<TextFormat, "bold" | "italic" | "underline" | "strike" | "textAlign" | "verticalAlign" | "fontFamily">;
export type TextStyleFlag = "bold" | "italic" | "underline" | "strike";
export const TEXT_STYLE_FLAGS: readonly TextStyleFlag[] = ["bold", "italic", "underline", "strike"];
export const TEXT_STYLE_KEYS = [...TEXT_STYLE_FLAGS, "textAlign", "verticalAlign", "fontFamily"] as const;

/** The six fonts the web offers (Survey's), with the short names its phone sheet shows. */
export const TEXT_FONT_CHOICES = [
  { value: "Arial", label: "Arial" },
  { value: "Helvetica", label: "Helvetica" },
  { value: "Times New Roman", label: "Times" },
  { value: "Courier New", label: "Courier" },
  { value: "Georgia", label: "Georgia" },
  { value: "Verdana", label: "Verdana" },
] as const;
export type TextFontName = typeof TEXT_FONT_CHOICES[number]["value"];

type Family = "sans" | "serif" | "mono";
const FAMILY: Record<TextFontName, Family> = {
  Arial: "sans", Helvetica: "sans", Verdana: "sans", "Times New Roman": "serif", Georgia: "serif", "Courier New": "mono",
};
// Android ships its generic families only. iOS has all six by name, the same
// faces the web reads on a Mac, so the wrap matches there.
const ANDROID: Record<Family, string> = { sans: "sans-serif", serif: "serif", mono: "monospace" };

/** The style keys of a saved format, or undefined when it has none. */
export function textStyleOf(format: TextFormat | undefined): TextStyle | undefined {
  if (!format) return undefined;
  const out: Record<string, unknown> = {};
  for (const key of TEXT_STYLE_KEYS) if (format[key] !== undefined) out[key] = format[key];
  return Object.keys(out).length ? out as TextStyle : undefined;
}

/** One change to the words' look, with defaults dropped (the web's patchTextFormat). */
export function patchTextStyle(current: TextStyle | undefined, patch: TextFormatPatch): TextStyle | undefined {
  return textStyleOf(patchTextFormat(current, patch));
}

/** The format with its style keys replaced by `style`; the frame keys are kept. */
export function withTextStyle(format: TextFormat | undefined, style: TextStyle | undefined): TextFormat | undefined {
  const next: Record<string, unknown> = { ...(format ?? {}) };
  for (const key of TEXT_STYLE_KEYS) delete next[key];
  Object.assign(next, textStyleOf(style) ?? {});
  return Object.keys(next).length ? next as TextFormat : undefined;
}

/** A stored style the database takes, holding style keys only. */
export function validTextStyle(value: unknown): value is TextStyle {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.keys(value).every((key) => (TEXT_STYLE_KEYS as readonly string[]).includes(key)) &&
    normalizeTextFormat(value) !== null;
}

export function sameTextStyle(a: TextStyle | undefined, b: TextStyle | undefined) {
  const left = textStyleOf(a), right = textStyleOf(b);
  return TEXT_STYLE_KEYS.every((key) => left?.[key] === right?.[key]);
}

export type NativeTextLook = {
  font: TextFontName;
  fontWeight: "400" | "700";
  fontStyle: "normal" | "italic";
  underline: boolean;
  strike: boolean;
  align: "left" | "center" | "right";
  vertical: "top" | "middle" | "bottom";
  /** Rough advance per character, as a share of the size, before the platform measures. */
  advance: (ch: string) => number;
};

/** The platform face for one of the offered fonts. Pure: the caller passes Platform.OS. */
export function nativeFontFamily(font: TextFontName, os: string) {
  return os === "android" ? ANDROID[FAMILY[font]] : font;
}

/** How the phone draws a format's words, the web's textFormatStyle and textVerticalStyle in native terms. */
export function nativeTextLook(format: TextFormat | undefined): NativeTextLook {
  const font = textFont(format).value as TextFontName;
  const family = FAMILY[font];
  const bold = !!format?.bold;
  // Justify has no native SVG form; its last line (and a single line) is left.
  const align = format?.textAlign === "center" || format?.textAlign === "right" ? format.textAlign : "left";
  const vertical = format?.verticalAlign === "middle" || format?.verticalAlign === "bottom" ? format.verticalAlign : "top";
  const wide = (bold ? 1.07 : 1) * (font === "Verdana" ? 1.12 : family === "serif" ? 0.95 : 1);
  const advance = family === "mono"
    ? () => 0.6
    : (ch: string) => wide * (/[ilI.,'! ]/.test(ch) ? 0.28 : /[MWmw]|[^\x00-\xff]/.test(ch) ? 0.94 : 0.56);
  return {
    font,
    fontWeight: bold ? "700" : "400",
    fontStyle: format?.italic ? "italic" : "normal",
    underline: !!format?.underline,
    strike: !!format?.strike,
    align,
    vertical,
    advance,
  };
}

/** Where a line of this length starts inside a box `inner` wide. */
export function alignedLineStart(align: NativeTextLook["align"], inner: number, length: number) {
  const room = Math.max(0, inner - length);
  return align === "center" ? room / 2 : align === "right" ? room : 0;
}

/** How far the words move down to sit in the middle or at the bottom of a taller box. */
export function verticalShift(vertical: NativeTextLook["vertical"], room: number) {
  if (!(room > 0)) return 0;
  return vertical === "middle" ? room / 2 : vertical === "bottom" ? room : 0;
}
