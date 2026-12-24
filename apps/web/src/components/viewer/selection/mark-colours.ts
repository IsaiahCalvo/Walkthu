/**
 * "Selected colors" in the Properties panel, as Survey's
 * (src/utils/selectionProperties.js colourKey and recolourObject): one swatch
 * for each colour in the pick, and a new one goes everywhere the old one was.
 */

/** One key for one colour, however it was written: "#F00", "#ff0000" and "rgb(255, 0, 0)". */
export function colourKey(colour: string | undefined): string {
  const text = colour?.trim().toLowerCase() ?? "";
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/.exec(text);
  if (rgb) {
    const [r, g, b] = rgb.slice(1, 4).map((part) => Math.round(Number(part)));
    return `${r},${g},${b},${Math.round((rgb[4] === undefined ? 1 : Number(rgb[4])) * 100)}`;
  }
  const hex = /^#([\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/.exec(text)?.[1];
  if (!hex) return text;
  const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join("") : hex;
  const at = (from: number) => parseInt(full.slice(from, from + 2), 16);
  return `${at(0)},${at(2)},${at(4)},${full.length === 8 ? Math.round((at(6) / 255) * 100) : 100}`;
}

type Painted = { color?: string; fillColor?: string; fillOpacity?: number };

/** The line's colour, and the fill's where one shows. */
export function paintColours({ color, fillColor, fillOpacity = 1 }: Painted): string[] {
  const fill = fillColor && fillColor !== "none" && fillColor !== "transparent" && fillOpacity > 0;
  return [...(color ? [color] : []), ...(fill ? [fillColor] : [])];
}

/** The change that turns one colour of a mark into another, or null when the mark has none of it. */
export function recolourPatch(paint: Painted, from: string, to: string): { color?: string; fillColor?: string } | null {
  const key = colourKey(from);
  if (!key || colourKey(to) === key) return null;
  const patch = {
    ...(colourKey(paint.color) === key ? { color: to } : {}),
    ...(colourKey(paint.fillColor) === key ? { fillColor: to } : {}),
  };
  return Object.keys(patch).length > 0 ? patch : null;
}
