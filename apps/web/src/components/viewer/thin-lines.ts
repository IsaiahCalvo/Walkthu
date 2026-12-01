"use client";

import { useEffect, useState } from "react";

// Nightly "suite-match": Survey's Thin PDF lines (Survey: src/utils/
// thinLines.js, flag 'thin-lines'; Drawboard's "Enhance thin PDF lines",
// Thin / Medium / Thick). Faint CAD hairlines fade when a big sheet is zoomed
// out; this darkens and widens them on screen only. It is a CSS filter on the
// page pictures (thin-lines.css): an SVG erode, so each pixel takes the
// darkest of its neighbours and dark ink grows. Never the marks, the nodes,
// the PDF, a print or an export.
//
// Chrome snaps an erode radius to whole device pixels, so the filters are
// written in device pixels (radius = n / devicePixelRatio) and rebuilt when
// the ratio changes. Thin is half way between the page as drawn and one
// pixel more; Medium is one pixel; Thick is half way between one and two.
//
// Saved on this device, like the page grid.

export const THIN_LINES_KEY = "walkthrough.thinLines";
export const THIN_LINES_ATTR = "data-thin-lines";
export const THIN_LINES_EVENT = "walkthrough:thin-lines";
export const THIN_LINES_DEFS_ID = "walkthrough-thin-lines-defs";

export type ThinLinesLevel = "off" | "thin" | "medium" | "thick";

type Level = Readonly<{ id: ThinLinesLevel; label: string; from?: number; to?: number; mix?: number }>;

export const THIN_LINE_LEVELS: ReadonlyArray<Level> = Object.freeze([
  Object.freeze({ id: "off", label: "Off" }),
  // `from` and `to` are erode sizes in device pixels (0 = as drawn); the
  // filter shows `mix` of `to` over `from`.
  Object.freeze({ id: "thin", label: "Thin", from: 0, to: 1, mix: 0.5 }),
  Object.freeze({ id: "medium", label: "Medium", from: 1, to: 1, mix: 1 }),
  Object.freeze({ id: "thick", label: "Thick", from: 1, to: 2, mix: 0.5 }),
] as Level[]);

const LEVEL_IDS = new Set<string>(THIN_LINE_LEVELS.map((level) => level.id));

export function normalizeThinLines(value: unknown): ThinLinesLevel {
  return typeof value === "string" && LEVEL_IDS.has(value) ? (value as ThinLinesLevel) : "off";
}

export function loadThinLines(): ThinLinesLevel {
  try {
    return normalizeThinLines(window.localStorage.getItem(THIN_LINES_KEY));
  } catch {
    return "off";
  }
}

function saveThinLines(level: ThinLinesLevel) {
  try {
    window.localStorage.setItem(THIN_LINES_KEY, level);
  } catch {
    // Blocked storage: the boost still shows until the page reloads.
  }
}

const fmt = (n: number) => String(Math.round(n * 10000) / 10000);

/** The SVG filter markup for every level at this pixel ratio. */
export function thinLinesFilterMarkup(dpr = 1): string {
  const ratio = dpr > 0 ? dpr : 1;
  const erode = (px: number, result: string) =>
    px > 0
      ? `<feMorphology in="SourceGraphic" operator="erode" radius="${fmt(px / ratio)}" result="${result}"/>`
      : `<feOffset in="SourceGraphic" dx="0" dy="0" result="${result}"/>`;
  return THIN_LINE_LEVELS.filter((level) => level.id !== "off")
    .map((level) => {
      const from = level.from ?? 0;
      const to = level.to ?? 0;
      const mix = level.mix ?? 1;
      const body =
        mix >= 1 || from === to
          ? erode(to, "out")
          : `${erode(from, "a")}${erode(to, "b")}<feComposite in="a" in2="b" operator="arithmetic" k1="0" k2="${fmt(1 - mix)}" k3="${fmt(mix)}" k4="0"/>`;
      return `<filter id="walkthrough-thin-lines-${level.id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">${body}</filter>`;
    })
    .join("");
}

/** Put (or refresh) the hidden filter defs in the page. */
export function ensureThinLinesFilters(
  doc: Document | null = typeof document !== "undefined" ? document : null,
  dpr: number = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
): SVGSVGElement | null {
  if (!doc?.body) return null;
  let svg = doc.getElementById(THIN_LINES_DEFS_ID) as SVGSVGElement | null;
  if (!svg) {
    svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("id", THIN_LINES_DEFS_ID);
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.style.position = "absolute";
    svg.style.pointerEvents = "none";
    doc.body.appendChild(svg);
  }
  const markup = `<defs>${thinLinesFilterMarkup(dpr)}</defs>`;
  if (svg.dataset.markup !== markup) {
    svg.innerHTML = markup;
    svg.dataset.markup = markup;
  }
  return svg;
}

export function applyThinLines(
  value: unknown,
  root: HTMLElement | null = typeof document !== "undefined" ? document.documentElement : null,
): void {
  if (!root) return;
  const level = normalizeThinLines(value);
  if (level === "off") {
    root.removeAttribute(THIN_LINES_ATTR);
    return;
  }
  ensureThinLinesFilters(root.ownerDocument);
  root.setAttribute(THIN_LINES_ATTR, level);
}

/** Pick a level: saves, applies, and tells every picker on screen. */
export function setThinLines(value: unknown): ThinLinesLevel {
  const level = normalizeThinLines(value);
  saveThinLines(level);
  applyThinLines(level);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(THIN_LINES_EVENT, { detail: level }));
  }
  return level;
}

/** [flag on, level, pick]. Starts off so the server and the first browser
 * render match; the flag and the saved level load after. */
export function useThinLines(enabled: boolean): [ThinLinesLevel, (level: ThinLinesLevel) => void] {
  const [value, setValue] = useState<ThinLinesLevel>("off");
  useEffect(() => {
    if (!enabled) return;
    queueMicrotask(() => setValue(loadThinLines()));
    const onEvent = (event: Event) => setValue(normalizeThinLines((event as CustomEvent).detail));
    window.addEventListener(THIN_LINES_EVENT, onEvent);
    return () => window.removeEventListener(THIN_LINES_EVENT, onEvent);
  }, [enabled]);
  useEffect(() => {
    applyThinLines(enabled ? value : "off");
  }, [enabled, value]);
  // The erode radius is in device pixels: rebuild it when the ratio moves
  // (browser zoom, a window dragged to another screen).
  useEffect(() => {
    if (!enabled || value === "off" || typeof window === "undefined" || !window.matchMedia) return;
    let query: MediaQueryList | null = null;
    const watch = () => {
      ensureThinLinesFilters();
      query?.removeEventListener?.("change", watch);
      query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      query.addEventListener?.("change", watch);
    };
    watch();
    return () => query?.removeEventListener?.("change", watch);
  }, [enabled, value]);
  return [enabled ? value : "off", (level: ThinLinesLevel) => setValue(setThinLines(level))];
}
