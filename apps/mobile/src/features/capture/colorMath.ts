// Colour helpers for the phone colour sheet (Survey's CompactColorPicker):
// presets, a saturation and brightness square, a hue strip and a hex field.

/**
 * Survey's one preset list (CompactColorPicker PRESET_COLORS): the same eight
 * on the phone and the desktop, in the colour sheet and the settings sheet.
 */
export const COLOR_PRESETS = ["#ff0000", "#0000ff", "#000000", "#ffffff", "#f97316", "#22c55e", "#0ea5e9", "#a855f7"] as const;

/** The strip's three quick colours (Survey's QUICK_COLOURS), red first: the app's own default. */
export const QUICK_COLOURS = ["#ff0000", "#0000ff", "#000000"] as const;
/** A highlighter's own three, yellow first (Survey's HIGHLIGHTER_QUICK_COLOURS). */
export const HIGHLIGHT_QUICK_COLOURS = ["#ffff00", "#22c55e", "#f472b6"] as const;
export const COLOUR_NAMES: Record<string, string> = {
  "#ff0000": "Red", "#0000ff": "Blue", "#000000": "Black", "#ffffff": "White", "#f97316": "Orange",
  "#22c55e": "Green", "#0ea5e9": "Sky", "#a855f7": "Purple", "#ffff00": "Yellow", "#f472b6": "Pink",
};

/** The same colour, whatever its case or shorthand. */
export function sameColour(a: string | null | undefined, b: string | null | undefined) {
  if (!a || !b) return false;
  return (normalizeHex(a) ?? a.toLowerCase()) === (normalizeHex(b) ?? b.toLowerCase());
}

function luminance(hex: string) {
  const value = normalizeHex(hex);
  if (!value) return 0;
  const channel = (i: number) => {
    const c = parseInt(value.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
/** A dark check on a light swatch, a white one on a dark swatch (Survey's swatchCheckInk). */
export function checkInk(hex: string) {
  return luminance(hex) > 0.45 ? "#131315" : "#ffffff";
}
/** White and near-white swatches take a hairline so they show on a light sheet. */
export function needsHairline(hex: string) {
  return luminance(hex) > 0.8;
}

function hslToHex(h: number, s: number, l: number) {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const part = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, "0");
  };
  return "#" + part(0) + part(8) + part(4);
}
const GRID_LIGHTNESS = [88, 72, 56, 44, 32, 20];
const GRID_GREY_LIGHTNESS = [100, 80, 60, 45, 25, 8];
/**
 * Survey's colour grid (CompactColorPicker buildGrid): six rows of one
 * lightness each, one column per hue (360 / (columns - 1) apart, 85%
 * saturation) and a grey column on the right that runs to real white and
 * near-black. The phone has twelve columns.
 */
export function colorGrid(columns = 12): string[][] {
  const hues = columns - 1;
  return GRID_LIGHTNESS.map((lightness, row) => [
    ...Array.from({ length: hues }, (_, column) => hslToHex(Math.round((column * 360) / hues), 85, lightness)),
    hslToHex(0, 0, GRID_GREY_LIGHTNESS[row]!),
  ]);
}

/** Survey keeps the last eight colours picked on the device (RECENT_COLORS_MAX). */
export const RECENT_MAX = 8;
export function rememberColour(recent: readonly string[], hex: string): string[] {
  const value = normalizeHex(hex);
  if (!value) return [...recent];
  return [value, ...recent.filter(color => !sameColour(color, value))].slice(0, RECENT_MAX);
}

/** "#abc", "abc", "#AABBCC" or "aabbcc" to "#aabbcc"; anything else to null. */
export function normalizeHex(input: string): string | null {
  const value = input.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(value)) return "#" + value.split("").map(c => c + c).join("");
  if (/^[0-9a-f]{6}$/.test(value)) return "#" + value;
  return null;
}

export type Hsv = { h: number; s: number; v: number };

export function hexToHsv(hex: string): Hsv {
  const value = normalizeHex(hex) ?? "#000000";
  const r = parseInt(value.slice(1, 3), 16) / 255;
  const g = parseInt(value.slice(3, 5), 16) / 255;
  const b = parseInt(value.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const hue = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((hue / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x]
    : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  const part = (n: number) => Math.round(Math.min(1, Math.max(0, n + m)) * 255).toString(16).padStart(2, "0");
  return "#" + part(r) + part(g) + part(b);
}

export const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));

/**
 * The colour the hex field should send, or null. The field sends a full
 * six-digit colour as it is typed, and again when typing ends (which catches a
 * three-digit short form): either sends only a colour not sent already, so one
 * typed colour is one write.
 */
export function hexToSend(text: string, lastSent: string | null | undefined): string | null {
  const value = normalizeHex(text);
  return value && !sameColour(value, lastSent) ? value : null;
}
