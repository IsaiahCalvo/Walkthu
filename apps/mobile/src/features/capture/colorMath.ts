// Colour helpers for the phone colour sheet (Survey's CompactColorPicker):
// presets, a saturation and brightness square, a hue strip and a hex field.

/** Survey's eight presets, then four of Walkthru's own: twelve across the sheet. */
export const COLOR_PRESETS = [
  "#ff0000", "#0000ff", "#000000", "#ffffff", "#f97316", "#22c55e", "#0ea5e9", "#a855f7",
  "#ffff00", "#c42747", "#f59e0b", "#00b878",
] as const;

/** A highlighter starts from its own light inks. */
export const HIGHLIGHT_PRESETS = [
  "#ffff00", "#86efac", "#93c5fd", "#f9a8d4", "#fdba74", "#fde047",
  "#ff0000", "#0000ff", "#f97316", "#22c55e", "#0ea5e9", "#a855f7",
] as const;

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
