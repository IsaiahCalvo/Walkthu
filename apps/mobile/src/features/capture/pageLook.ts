import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Survey's two page looks for the phone's View card (KAL-951): Dark pages and
 * Thin PDF lines. Both change only the drawing's own picture, on this screen:
 * marks, Nodes, selection, the paper round the page, prints and exports keep
 * their colours.
 *
 * Survey: src/utils/darkPages.js + src/styles/darkPages.css (the page canvas
 * gets `filter: invert(0.9) hue-rotate(180deg)`), and src/utils/thinLines.js
 * + src/styles/thinLines.css (an SVG erode, Off / Thin / Medium / Thick, in
 * device pixels). Walkthru's web View card keeps the same two choices under
 * the same keys (apps/web/src/components/viewer/dark-pages.ts, thin-lines.ts),
 * so the phone saves them under those keys and values too: on this device,
 * not on the account, as both do.
 */

export const DARK_PAGES_KEY = "walkthrough.darkPages";
export const THIN_LINES_KEY = "walkthrough.thinLines";

/** Survey's filter on the page picture, word for word (darkPages.css). */
export const DARK_PAGES_CSS = "invert(0.9) hue-rotate(180deg)";
/** The same, as React Native's `filter` style (Android draws it with one colour matrix). */
export const DARK_PAGES_FILTER = [{ invert: 0.9 }, { hueRotate: "180deg" }] as const;
/** White paper under the filter: 255 x (1 - 0.9) = 25.5. The page's own box takes it while its picture loads, as on the web. */
export const DARK_PAGE_FILL = "#1a1a1a";

export type ThinLinesLevel = "off" | "thin" | "medium" | "thick";
type Level = Readonly<{ id: ThinLinesLevel; label: string; from?: number; to?: number; mix?: number }>;

/** Survey's levels (thinLines.js): erode sizes in device pixels, `mix` of `to` over `from`. */
export const THIN_LINE_LEVELS: ReadonlyArray<Level> = Object.freeze([
  Object.freeze({ id: "off", label: "Off" }),
  Object.freeze({ id: "thin", label: "Thin", from: 0, to: 1, mix: 0.5 }),
  Object.freeze({ id: "medium", label: "Medium", from: 1, to: 1, mix: 1 }),
  Object.freeze({ id: "thick", label: "Thick", from: 1, to: 2, mix: 0.5 }),
] as Level[]);

const LEVEL_IDS = new Set<string>(THIN_LINE_LEVELS.map(level => level.id));

export function normalizeThinLines(value: unknown): ThinLinesLevel {
  return typeof value === "string" && LEVEL_IDS.has(value) ? (value as ThinLinesLevel) : "off";
}

/** Survey's word under the level picker (ThinLinesMenu.jsx). */
export const THIN_LINES_HINT = "Makes faint lines easier to see. Only on your screen.";

// ---- The colour transform -------------------------------------------------

/** A 4x5 colour matrix, rows R G B A, the fifth column the offset (0..1). */
export type ColorMatrix = readonly number[];

/** W3C Filter Effects: invert(amount). */
export function invertMatrix(amount: number): ColorMatrix {
  const slope = 1 - 2 * amount;
  return [slope, 0, 0, 0, amount, 0, slope, 0, 0, amount, 0, 0, slope, 0, amount, 0, 0, 0, 1, 0];
}

/** W3C Filter Effects: hue-rotate(degrees). */
export function hueRotateMatrix(degrees: number): ColorMatrix {
  const a = degrees * Math.PI / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  return [
    0.213 + 0.787 * cos - 0.213 * sin, 0.715 - 0.715 * cos - 0.715 * sin, 0.072 - 0.072 * cos + 0.928 * sin, 0, 0,
    0.213 - 0.213 * cos + 0.143 * sin, 0.715 + 0.285 * cos + 0.140 * sin, 0.072 - 0.072 * cos - 0.283 * sin, 0, 0,
    0.213 - 0.213 * cos - 0.787 * sin, 0.715 - 0.715 * cos + 0.715 * sin, 0.072 + 0.928 * cos + 0.072 * sin, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

/** `second` after `first`, as one matrix. */
export function chainMatrices(first: ColorMatrix, second: ColorMatrix): ColorMatrix {
  const out: number[] = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      let sum = col === 4 ? second[row * 5 + 4] : 0;
      for (let k = 0; k < 4; k++) sum += second[row * 5 + k] * first[k * 5 + col];
      out.push(sum);
    }
  }
  return out;
}

/** Survey's `invert(0.9) hue-rotate(180deg)` as the one matrix both steps make. */
export function darkPagesMatrix(): ColorMatrix {
  return chainMatrices(invertMatrix(0.9), hueRotateMatrix(180));
}

/** Run a colour (0..1 channels) through a matrix, clamped as a screen shows it. */
export function applyMatrix(matrix: ColorMatrix, [r, g, b]: readonly [number, number, number]): [number, number, number] {
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const channel = (row: number) => clamp(matrix[row * 5] * r + matrix[row * 5 + 1] * g + matrix[row * 5 + 2] * b + matrix[row * 5 + 4]);
  return [channel(0), channel(1), channel(2)];
}

/**
 * iOS has no invert filter for a view, so the phone builds Survey's look
 * there from parts the GPU blends, with no copy of the picture:
 * hue-rotate(180deg) on the picture itself, then two flat layers over it,
 * multiply by 0.8 and difference with 0.9, which make 0.9 - 0.8c = invert(0.9).
 * Hue rotation and the invert can run in either order (the hue matrix keeps
 * grey grey), so the sum is Survey's matrix.
 */
export const DARK_PAGES_IOS = Object.freeze({
  filter: [{ hueRotate: "180deg" }] as const,
  layers: Object.freeze([
    Object.freeze({ color: "#cccccc", blend: "multiply" as const }),
    Object.freeze({ color: "#e6e6e6", blend: "difference" as const }),
  ]),
});

/** What the iOS layers make of one colour (for tests). */
export function iosDarkPages(rgb: readonly [number, number, number]): [number, number, number] {
  const turned = applyMatrix(hueRotateMatrix(180), rgb);
  const [multiply, difference] = DARK_PAGES_IOS.layers.map(layer => parseInt(layer.color.slice(1, 3), 16) / 255);
  return turned.map(c => Math.abs(difference - c * multiply)) as [number, number, number];
}

/**
 * Whether the floor on screen is a picture plan: true or false once that
 * floor's own answer is in, else null (not known yet, or the lookup failed).
 * Dark pages and Thin PDF lines draw only on a plan known to be a PDF, so a
 * picture plan is never darkened while its answer is on the way, and a new
 * floor never borrows the floor before's answer.
 */
export function photoPlanKnown(lookup: { floorId: string; photo: boolean | null } | null, floorId: string | null | undefined) {
  return lookup && floorId && lookup.floorId === floorId ? lookup.photo : null;
}

// ---- Saved on this device -------------------------------------------------

export type PageLookStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export type PageLook = { darkPages: boolean; thinLines: ThinLinesLevel };
export const PAGE_LOOK_DEFAULT: PageLook = Object.freeze({ darkPages: false, thinLines: "off" });

export async function loadPageLook(storage: PageLookStorage = AsyncStorage): Promise<PageLook> {
  const read = async (key: string) => {
    try { return await storage.getItem(key); } catch { return null; }
  };
  const [dark, thin] = await Promise.all([read(DARK_PAGES_KEY), read(THIN_LINES_KEY)]);
  return { darkPages: dark === "1", thinLines: normalizeThinLines(thin) };
}

export async function saveDarkPages(on: boolean, storage: PageLookStorage = AsyncStorage) {
  try { await storage.setItem(DARK_PAGES_KEY, on ? "1" : "0"); } catch { /* The choice holds for this visit. */ }
}

export async function saveThinLines(level: ThinLinesLevel, storage: PageLookStorage = AsyncStorage) {
  try { await storage.setItem(THIN_LINES_KEY, normalizeThinLines(level)); } catch { /* The choice holds for this visit. */ }
}

/** The two looks, read once from this device and saved on each change. */
export function usePageLook(storage: PageLookStorage = AsyncStorage) {
  const [look, setLook] = useState<PageLook>(PAGE_LOOK_DEFAULT);
  // A pick made before the saved looks are read wins over what was saved.
  const touched = useRef({ darkPages: false, thinLines: false });
  useEffect(() => {
    let live = true;
    void loadPageLook(storage).then(saved => {
      if (!live) return;
      setLook(current => ({
        darkPages: touched.current.darkPages ? current.darkPages : saved.darkPages,
        thinLines: touched.current.thinLines ? current.thinLines : saved.thinLines,
      }));
    });
    return () => { live = false; };
  }, [storage]);
  const setDarkPages = useCallback((on: boolean) => {
    touched.current.darkPages = true;
    setLook(current => ({ ...current, darkPages: on }));
    void saveDarkPages(on, storage);
  }, [storage]);
  const setThinLines = useCallback((level: ThinLinesLevel) => {
    touched.current.thinLines = true;
    const next = normalizeThinLines(level);
    setLook(current => ({ ...current, thinLines: next }));
    void saveThinLines(next, storage);
  }, [storage]);
  return { ...look, setDarkPages, setThinLines };
}
