// How a Category's Node looks: the web's rules, copied so a look made on the
// phone and a look made on the web read the same everywhere. Source of truth:
// apps/web/src/components/upload/templates/template-node-appearance.ts,
// template-appearance-model.ts and node-pin.tsx. Plain data and pure helpers,
// so the tests can read it without React Native.

/** A node with no Category, or a ring the data leaves out, wears coral. */
export const DEFAULT_RING = "#e07a5e";

/** A new Category's fill: white, as the Default node tile is. */
export const DEFAULT_FILL = "#ffffff";

/** The web's eleven named colours, in the web's order (template-node-appearance.ts). */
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
] as const;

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

/** A swatch's name read aloud: its preset name, else its hex code. */
export function colorName(hex: string): string {
  return PRESET_COLOR_NAMES[hex.trim().toLowerCase()] ?? hex;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(value: string): boolean {
  return HEX_COLOR_RE.test(value.trim());
}

/**
 * The server's colour rule (template-actions.ts cleanOptionalColor): blank is
 * null (no ring, no fill, auto text), else a lower-case #rrggbb.
 */
export function cleanOptionalColor(value: string | null | undefined): { ok: true; value: string | null } | { ok: false; reason: string } {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return { ok: true, value: null };
  if (!HEX_COLOR_RE.test(trimmed)) return { ok: false, reason: "Use a hex color like #2563eb." };
  return { ok: true, value: trimmed.toLowerCase() };
}

/**
 * What a hex field's text applies, as it is typed: blank (none or automatic)
 * or a whole #rrggbb ("#" optional), lower case; null while it is half typed,
 * so "#2" never reaches a colour.
 */
export function hexFromDraft(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return "";
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return HEX_COLOR_RE.test(withHash) ? withHash.toLowerCase() : null;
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

/** A light swatch takes a dark check mark (Survey's quickStylePresets). */
export function isLightColor(hex: string): boolean {
  return pickContrastTextColor(hex) === "#000000";
}

/** The automatic glyph: the first character of the name, "·" when there is none. */
export function glyphFor(name: string | null | undefined): string {
  if (!name) return "·";
  const trimmed = name.trim();
  if (!trimmed) return "·";
  const IntlWithSegmenter = Intl as typeof Intl & {
    Segmenter?: new (locale?: string, options?: { granularity: "grapheme" }) => {
      segment(text: string): Iterable<{ segment: string }>;
    };
  };
  if (typeof Intl !== "undefined" && IntlWithSegmenter.Segmenter) {
    for (const part of new IntlWithSegmenter.Segmenter(undefined, { granularity: "grapheme" }).segment(trimmed)) {
      return part.segment;
    }
  }
  return Array.from(trimmed)[0] || "·";
}

/**
 * A new Category's ring: a preset no other Category in the template wears,
 * never white (a white ring on the white fill drew an invisible Node).
 */
export function pickUniqueRingColor(
  templateCategories: ReadonlyArray<{ color: string | null }>,
  random: () => number = Math.random,
): string {
  const used = new Set(templateCategories.map((t) => (t.color ?? "").toLowerCase()));
  const ringChoices = PRESET_COLORS.filter((c) => c !== DEFAULT_FILL);
  const available = ringChoices.filter((c) => !used.has(c));
  const pool = available.length > 0 ? available : ringChoices;
  return pool[Math.floor(random() * pool.length)] ?? pool[0]!;
}

export type ResolvedGlyph = { kind: "icon"; url: string } | { kind: "glyph"; text: string };

export function resolveNodeGlyph(category: {
  name?: string | null;
  glyph?: string | null;
  iconUrl?: string | null;
} | null | undefined): ResolvedGlyph {
  const iconUrl = category?.iconUrl ?? null;
  if (iconUrl) return { kind: "icon", url: iconUrl };
  const customGlyph = category?.glyph?.trim();
  if (customGlyph) return { kind: "glyph", text: customGlyph.slice(0, 2) };
  return { kind: "glyph", text: glyphFor(category?.name) };
}

export type IconMode = "inset" | "fullbleed";

/** Everything a pin needs: the look columns of a Category. */
export type NodeLook = {
  name: string | null;
  /** null or "" is no ring; undefined falls back to coral. */
  color: string | null | undefined;
  /** null or "" is no fill; undefined falls back to white. */
  fill: string | null | undefined;
  textColor: string | null | undefined;
  glyph: string | null | undefined;
  iconUrl?: string | null;
  iconMode?: IconMode | null;
  iconOffsetX?: number | null;
  iconOffsetY?: number | null;
  iconScale?: number | null;
};

export type PinPaint = {
  ring: string | null;
  fill: string | null;
  text: string;
  /** White letters on no fill get a black outline so they read on light paper. */
  outline: boolean;
  glyph: ResolvedGlyph;
  /** The icon is the Node: no circle, no ring. */
  fullbleed: boolean;
  ringWidth: number;
  fontSize: number;
  offsetX: number;
  offsetY: number;
  scale: number;
};

/** The web's NodePin rules, as numbers and colours a native view can draw. */
export function pinPaint(look: NodeLook, size: number): PinPaint {
  // An icon-only Node whose icon can't be drawn (offline, or not signed yet)
  // has no colours of its own: it wears the default ring and fill, so its
  // letter never draws as a bare white mark on paper.
  if (look.iconMode === "fullbleed" && !look.iconUrl) {
    look = { ...look, color: look.color || undefined, fill: look.fill || undefined, textColor: look.textColor || null };
  }
  const ringIsTransparent = look.color === "" || look.color === null;
  const fillIsTransparent = look.fill === "" || look.fill === null;
  const ring = ringIsTransparent ? null : (look.color ?? DEFAULT_RING);
  const fill = fillIsTransparent ? null : (look.fill ?? DEFAULT_FILL);
  const text = look.textColor
    ? look.textColor
    : fillIsTransparent
      ? ring ? pickContrastTextColor(ring) : "#ffffff"
      : (ring ?? "#000000");
  const glyph = resolveNodeGlyph({ name: look.name, glyph: look.glyph, iconUrl: look.iconUrl });
  return {
    ring,
    fill,
    text,
    outline: fillIsTransparent && text.toLowerCase() === "#ffffff",
    glyph,
    fullbleed: look.iconMode === "fullbleed" && glyph.kind === "icon",
    ringWidth: ring ? Math.max(2, size * 0.11) : 0,
    fontSize: size * 0.42,
    offsetX: look.iconOffsetX ?? 0,
    offsetY: look.iconOffsetY ?? 0,
    scale: look.iconScale ?? 1,
  };
}

/** A Category's stored look, in the database's own column names. */
export type CategoryLookColumns = {
  name: string;
  color: string | null;
  fill_color?: string | null;
  text_color?: string | null;
  glyph?: string | null;
  icon_storage_path?: string | null;
  icon_mode?: IconMode | null;
  icon_offset_x?: number | null;
  icon_offset_y?: number | null;
  icon_scale?: number | null;
};

/** The Node look sheet's fields (web: TemplateAppearanceEditorState). */
export type LookState = {
  ringColor: string;
  fillColor: string;
  textColor: string;
  glyph: string;
  iconMode: IconMode;
  iconOffsetX: number;
  iconOffsetY: number;
  iconScale: number;
};

/** The sheet opens on what is saved; the glyph field shows the automatic letter. */
export function lookStateFrom(category: CategoryLookColumns): LookState {
  return {
    ringColor: category.color ?? "",
    fillColor: category.fill_color ?? "",
    textColor: category.text_color ?? "",
    glyph: category.glyph?.trim() || glyphFor(category.name),
    iconMode: category.icon_mode === "fullbleed" ? "fullbleed" : "inset",
    iconOffsetX: category.icon_offset_x ?? 0,
    iconOffsetY: category.icon_offset_y ?? 0,
    iconScale: category.icon_scale ?? 1,
  };
}

export function isLookDirty(category: CategoryLookColumns, state: LookState): boolean {
  const base = lookStateFrom(category);
  return (Object.keys(base) as Array<keyof LookState>).some((key) => base[key] !== state[key]);
}

/** The columns a save writes (web: buildTemplateAppearanceUpdate). */
export type LookPatch = {
  color: string | null;
  fill_color: string | null;
  text_color: string | null;
  glyph: string | null;
  icon_mode: IconMode;
  icon_offset_x: number;
  icon_offset_y: number;
  icon_scale: number;
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

/**
 * Builds the saved columns with the server's checks
 * (template-actions.ts updateTemplateNodeTypeAction): colours are hex or
 * null, the glyph is at most two characters (UTF-16 units, as the web's
 * field and server cut it) or null for automatic, an icon that is the whole
 * Node drops ring, fill and text colour, and framing is clamped.
 */
export function buildLookPatch(state: LookState, hasIcon: boolean): { ok: true; patch: LookPatch } | { ok: false; reason: string } {
  const iconOnly = hasIcon && state.iconMode === "fullbleed";
  const ring = cleanOptionalColor(iconOnly ? "" : state.ringColor);
  if (!ring.ok) return ring;
  const fill = cleanOptionalColor(iconOnly ? "" : state.fillColor);
  if (!fill.ok) return fill;
  const text = cleanOptionalColor(iconOnly ? "" : state.textColor);
  if (!text.ok) return text;
  if (![state.iconOffsetX, state.iconOffsetY, state.iconScale].every(Number.isFinite)) {
    return { ok: false, reason: "Invalid icon offset." };
  }
  const glyph = state.glyph.trim();
  // "No ring" means something only while there is an icon: without one the
  // Node is an inset pin, and its colours are kept (the server clears them
  // for fullbleed).
  return {
    ok: true,
    patch: {
      color: ring.value,
      fill_color: fill.value,
      text_color: text.value,
      glyph: glyph ? glyph.slice(0, 2) : null,
      icon_mode: iconOnly ? "fullbleed" : "inset",
      icon_offset_x: clamp(state.iconOffsetX, -1, 1),
      icon_offset_y: clamp(state.iconOffsetY, -1, 1),
      icon_scale: clamp(state.iconScale, 0.1, 4),
    },
  };
}

/**
 * Remove icon: the Category goes back to an inset pin. An icon-only one has
 * no colours left (fullbleed clears them), so it takes a ring no other
 * Category in its template wears and a white fill; an inset one keeps its own.
 */
export function removeIconPatch(
  category: Pick<CategoryLookColumns, "icon_mode" | "color" | "fill_color">,
  siblings: ReadonlyArray<{ color: string | null }>,
  random: () => number = Math.random,
): { icon_storage_path: null; icon_mode: IconMode; color?: string; fill_color?: string; text_color?: null } {
  if (category.icon_mode !== "fullbleed") return { icon_storage_path: null, icon_mode: "inset" };
  return {
    icon_storage_path: null,
    icon_mode: "inset",
    color: category.color || pickUniqueRingColor(siblings, random),
    fill_color: category.fill_color || DEFAULT_FILL,
    text_color: null,
  };
}

// ------------------------------------------------- Survey's colour picker

/** HSL to #rrggbb (Survey's CompactColorPicker), so every cell hands back a hex. */
export function hslToHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const light = l / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r1, g1, b1] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = light - c / 2;
  const pair = (channel: number) => `0${Math.round(Math.max(0, Math.min(255, channel))).toString(16)}`.slice(-2);
  return `#${pair((r1 + m) * 255)}${pair((g1 + m) * 255)}${pair((b1 + m) * 255)}`;
}

const GRID_LIGHTNESS = [88, 72, 56, 44, 32, 20];
const GRID_GREY_LIGHTNESS = [100, 80, 60, 45, 25, 8];

/** Survey's phone grid: six rows of one lightness each, a hue per column, greys last. */
export function colorGrid(columns = 12): string[][] {
  const hues = columns - 1;
  return GRID_LIGHTNESS.map((lightness, row) => {
    const cells: string[] = [];
    for (let column = 0; column < hues; column += 1) cells.push(hslToHex(Math.round((column * 360) / hues), 85, lightness));
    cells.push(hslToHex(0, 0, GRID_GREY_LIGHTNESS[row]!));
    return cells;
  });
}

export function relativeLuminance(hex: string): number | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const channel = (at: number) => {
    const value = parseInt(m[1]!.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

/**
 * Survey's chosen mark (quickStylePresets.js): a ring in the swatch's own
 * colour, a gap, a check. A ring too dark to see on the panel turns light
 * grey; a light swatch takes a dark check.
 */
export function chosenMark(hex: string, panelHex = "#1c1c1e"): { ring: string; check: string } {
  const own = relativeLuminance(hex) ?? 0;
  const panel = relativeLuminance(panelHex) ?? 0.0116;
  const contrast = (Math.max(own, panel) + 0.05) / (Math.min(own, panel) + 0.05);
  return {
    ring: contrast < 1.6 ? "#d7dce5" : hex,
    check: own > 0.45 ? "#0b0d12" : "#ffffff",
  };
}
