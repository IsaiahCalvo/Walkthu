// What native's own controls set on the phone plan page (KAL-953 tools
// round): the palette's colours and widths, the eraser, "Annotate with:
// Stylus only" and the View card's page looks. Native keeps those controls;
// the page draws with the web's own stores (stroke-style-store.ts,
// draw-input-settings.ts) and page looks (dark-pages.ts, thin-lines.ts,
// paper-overlays.ts), so each is set here from native's message.

import {
  BRIDGE_STYLE_TOOLS,
  bridgeThinLines,
  isBridgeTool,
  type BridgeLook,
  type BridgeStyles,
  type BridgeTool,
  type BridgeToolStyle,
  type WalkOpenPayload,
} from "@walkthrough/shared";
import { applyDarkPages } from "@/components/viewer/dark-pages";
import { applyPaperOverlay, PAPER_NONE } from "@/components/viewer/paper-overlays";
import { applyThinLines } from "@/components/viewer/thin-lines";
import { PHONE_FOOT_INSET_VAR, PHONE_KEYBOARD_INSET_EVENT, PHONE_KEYBOARD_INSET_VAR } from "@/lib/phone-foot-inset";
import { setDrawInputSetting } from "@/components/viewer/stroke-layer/draw-input-settings";
import {
  getStrokeStyleStore,
  type StrokeStyleStore,
  type StrokeToolStyle,
} from "@/components/viewer/stroke-layer/stroke-style-store";
import type { ToolId } from "@/components/viewer/viewer-toolbar";

/**
 * The tool the page's layers run for native's tool: Counter pans (native
 * numbers each tap). A name this page doesn't know pans too, never runs as a
 * web tool.
 */
export function pageToolOf(tool: BridgeTool): ToolId {
  if (tool === "counter" || !isBridgeTool(tool)) return "pan";
  return tool as ToolId;
}

/** The page a walk opens on: the one native asked for when it is there, else the first. */
export function openingPageKey(open: Pick<WalkOpenPayload, "pageKey" | "pages">): string | null {
  const wanted = open.pageKey;
  if (wanted && open.pages.some((page) => page.key === wanted)) return wanted;
  return open.pages[0]?.key ?? null;
}

/**
 * One tool's look as the web's style store takes it. Every key the palette
 * owns is written, an absent one as undefined, so a fill or a head taken off
 * on the phone is taken off here too (the store drops undefined keys).
 */
export function strokeStyleOf(tool: string, style: BridgeToolStyle): Partial<StrokeToolStyle> {
  if (tool === "text" || tool === "callout") {
    return {
      color: style.color,
      // The web's text tools keep their words' size as their width.
      widthPx: style.fontSizePx ?? style.widthPx,
      opacity: style.opacity ?? 1,
      textFormat: style.textFormat as StrokeToolStyle["textFormat"],
    };
  }
  return {
    color: style.color,
    widthPx: style.widthPx,
    opacity: style.opacity ?? 1,
    // A cloud keeps its bumps: native's line styles never include "cloud".
    ...(tool === "shape-cloud" ? {} : { lineStyle: style.lineStyle ?? "solid" }),
    fillColor: style.fillColor,
    fillOpacity: style.fillColor ? (style.fillOpacity ?? 1) : undefined,
    startArrowhead: style.startArrowhead as StrokeToolStyle["startArrowhead"],
    endArrowhead: style.endArrowhead as StrokeToolStyle["endArrowhead"],
  };
}

/** Native's palette onto the page's style store. */
export function applyPhonePlanStyles(styles: BridgeStyles, store: StrokeStyleStore = getStrokeStyleStore()) {
  for (const tool of BRIDGE_STYLE_TOOLS) {
    const style = styles.tools[tool];
    if (style && typeof style.color === "string" && Number.isFinite(style.widthPx)) {
      store.setToolStyle(tool, strokeStyleOf(tool, style));
    }
  }
  if (styles.eraser && Number.isFinite(styles.eraser.radiusPx)) {
    store.setEraserSettings({ radiusPx: styles.eraser.radiusPx, mode: styles.eraser.mode === "partial" ? "partial" : "entire" });
  }
}

/** "Annotate with: Stylus only": a finger pans, only a pen draws (the web's stylusOnly). */
export function applyPhonePlanPenOnly(penOnly: boolean | undefined) {
  if (penOnly === undefined) return;
  setDrawInputSetting("stylusOnly", penOnly);
}

/** The View card's page looks on this page's <html>, as the web viewer sets them. */
export function applyPhonePlanLook(look: Partial<BridgeLook>, root: HTMLElement = document.documentElement) {
  if (look.darkPages !== undefined) applyDarkPages(Boolean(look.darkPages));
  if (look.thinLines !== undefined) applyThinLines(bridgeThinLines(look.thinLines), root);
  if (look.paper !== undefined) applyPaperOverlay(typeof look.paper === "string" ? look.paper : PAPER_NONE, root);
  if (look.footInset !== undefined) {
    const inset = Number(look.footInset);
    root.style.setProperty(PHONE_FOOT_INSET_VAR, `${Number.isFinite(inset) ? Math.max(0, Math.round(inset)) : 0}px`);
  }
  if (look.keyboardInset !== undefined) {
    const inset = Number(look.keyboardInset);
    root.style.setProperty(PHONE_KEYBOARD_INSET_VAR, `${Number.isFinite(inset) ? Math.max(0, Math.round(inset)) : 0}px`);
    // Tell a box being typed in, so it moves above the keyboard as it rises.
    window.dispatchEvent(new Event(PHONE_KEYBOARD_INSET_EVENT));
  }
}

/** The middle of a mark's points (the web's Annotations list centre), or null for none. */
export function markCenter(stroke: unknown): { xPct: number; yPct: number } | null {
  const points = (stroke as { points?: unknown } | null)?.points;
  if (!Array.isArray(points)) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points as Array<{ xPct?: unknown; yPct?: unknown }>) {
    const x = point?.xPct;
    const y = point?.yPct;
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  if (minX === Infinity) return null;
  return { xPct: (minX + maxX) / 2, yPct: (minY + maxY) / 2 };
}

/**
 * A page's size at native's own 100% (its width fits the screen), from its
 * box: native's Counter sizes its number against that page, so a number
 * placed here reads the same as one placed on native's plan.
 */
export function tapSizeAtFit(
  box: HTMLElement,
  viewport: HTMLElement | null,
): { widthPx: number; heightPx: number } | null {
  const boxWidth = box.offsetWidth;
  const boxHeight = box.offsetHeight;
  const fitWidth = viewport?.clientWidth || (typeof window !== "undefined" ? window.innerWidth : 0);
  if (!(boxWidth > 0 && boxHeight > 0 && fitWidth > 0)) return null;
  return { widthPx: fitWidth, heightPx: (fitWidth * boxHeight) / boxWidth };
}
