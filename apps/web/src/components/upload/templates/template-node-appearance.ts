export const DEFAULT_RING = "#e07a5e";

// White fill matches the Default-node tile in the viewer dock so a freshly
// created category looks the same as the Default node until the user picks.
export const DEFAULT_FILL = "#ffffff";

export const PRESET_COLORS = [
  "#000000",
  "#ffffff",
  "#dc2626",
  "#d97706",
  "#ca8a04",
  "#16a34a",
  "#0891b2",
  "#2563eb",
  "#7c3aed",
  "#db2777",
  "#525252",
];

/** The preset colors' names, read aloud and shown in each swatch's tooltip
 * (a hex code tells nobody which swatch is which). */
export const PRESET_COLOR_NAMES: Readonly<Record<string, string>> = {
  "#000000": "Black",
  "#ffffff": "White",
  "#dc2626": "Red",
  "#d97706": "Orange",
  "#ca8a04": "Yellow",
  "#16a34a": "Green",
  "#0891b2": "Teal",
  "#2563eb": "Blue",
  "#7c3aed": "Purple",
  "#db2777": "Pink",
  "#525252": "Gray",
};

/** A swatch's name: its preset name, else its hex code. */
export function colorName(hex: string): string {
  return PRESET_COLOR_NAMES[hex.trim().toLowerCase()] ?? hex;
}

export function pickContrastTextColor(bgHex: string): "#000000" | "#ffffff" {
  const m = bgHex.trim().replace("#", "");
  if (m.length !== 6) return "#000000";
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return "#000000";
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 128 ? "#000000" : "#ffffff";
}

export function glyphFor(name: string | null | undefined) {
  if (!name) return "·";
  const trimmed = name.trim();
  if (!trimmed) return "·";
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    for (const part of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(trimmed)) {
      return part.segment;
    }
  }
  return Array.from(trimmed)[0] || "·";
}

export function pickUniqueRingColor(
  templateNodeTypes: ReadonlyArray<{ color: string | null }>,
): string {
  const used = new Set(
    templateNodeTypes.map((t) => (t.color ?? "").toLowerCase()),
  );
  // Never pick a ring that matches the default white fill: a white ring on a
  // white fill drew an invisible Node. White stays a colour users can pick.
  const ringChoices = PRESET_COLORS.filter((c) => c.toLowerCase() !== DEFAULT_FILL);
  const available = ringChoices.filter((c) => !used.has(c.toLowerCase()));
  const pool = available.length > 0 ? available : ringChoices;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function resolveNodeGlyph(
  nodeType:
    | {
        name?: string | null;
        glyph?: string | null;
        iconSignedUrl?: string | null;
      }
    | null
    | undefined,
): { kind: "icon"; url: string } | { kind: "glyph"; text: string } {
  const iconUrl = nodeType?.iconSignedUrl ?? null;
  if (iconUrl) return { kind: "icon", url: iconUrl };
  const customGlyph = nodeType?.glyph?.trim();
  if (customGlyph) return { kind: "glyph", text: customGlyph.slice(0, 2) };
  return { kind: "glyph", text: glyphFor(nodeType?.name) };
}
