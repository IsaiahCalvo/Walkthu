// @vitest-environment jsdom
// Native's palette, Stylus only and page looks as the phone plan page sets
// them on the web's own stores (KAL-953 tools round).

import { afterEach, describe, expect, it } from "vitest";
import type { BridgeStyles } from "@walkthrough/shared";
import { createStrokeStyleStore } from "@/components/viewer/stroke-layer/stroke-style-store";
import { phoneFootInset } from "@/lib/phone-foot-inset";
import {
  applyPhonePlanLook,
  applyPhonePlanPenOnly,
  applyPhonePlanStyles,
  markCenter,
  openingPageKey,
  pageToolOf,
  strokeStyleOf,
  tapSizeAtFit,
} from "./phone-plan-tools";

afterEach(() => {
  applyPhonePlanLook({ darkPages: false, thinLines: "off", paper: "none" });
  window.localStorage.clear();
});

const styles = (tools: BridgeStyles["tools"], eraser: BridgeStyles["eraser"] = { radiusPx: 10, mode: "entire" }): BridgeStyles => ({
  tools,
  eraser,
});

describe("native's palette on the page", () => {
  it("draws the pen and highlighter in native's colour, width and opacity", () => {
    const store = createStrokeStyleStore();
    applyPhonePlanStyles(
      styles({
        pen: { color: "#3b82f6", widthPx: 4, opacity: 0.5 },
        highlighter: { color: "#86efac", widthPx: 20 },
      }),
      store,
    );
    expect(store.getState().pen).toMatchObject({ color: "#3b82f6", widthPx: 4, opacity: 0.5, lineStyle: "solid" });
    expect(store.getState().highlighter).toMatchObject({ color: "#86efac", widthPx: 20, opacity: 1 });
  });

  it("measures with the Measure strip's colour, width and line style (KAL-959)", () => {
    const store = createStrokeStyleStore();
    applyPhonePlanStyles(styles({ "measure-area": { color: "#3b82f6", widthPx: 3, lineStyle: "dashed" } }), store);
    expect(store.getState().shapes["measure-area"]).toMatchObject({ color: "#3b82f6", widthPx: 3, lineStyle: "dashed", opacity: 1 });
  });

  it("takes a fill and a head off when native's paint has none, and keeps the cloud's bumps", () => {
    const store = createStrokeStyleStore();
    applyPhonePlanStyles(
      styles({
        "shape-rect": { color: "#ef4444", widthPx: 2, fillColor: "#ffff00", fillOpacity: 0.25, lineStyle: "dashed" },
        "shape-arrow": { color: "#000000", widthPx: 3, endArrowhead: "solidTriangle", startArrowhead: "solidTriangle" },
        "shape-cloud": { color: "#22c55e", widthPx: 2.5, lineStyle: "dashed" },
      }),
      store,
    );
    expect(store.getState().shapes["shape-rect"]).toMatchObject({
      fillColor: "#ffff00",
      fillOpacity: 0.25,
      lineStyle: "dashed",
    });
    expect(store.getState().shapes["shape-arrow"]).toMatchObject({
      startArrowhead: "solidTriangle",
      endArrowhead: "solidTriangle",
    });
    expect(store.getState().shapes["shape-cloud"]).toMatchObject({ color: "#22c55e", lineStyle: "cloud" });

    applyPhonePlanStyles(
      styles({
        "shape-rect": { color: "#ef4444", widthPx: 2 },
        "shape-arrow": { color: "#000000", widthPx: 3, endArrowhead: "vShape" },
      }),
      store,
    );
    expect(store.getState().shapes["shape-rect"].fillColor).toBeUndefined();
    expect(store.getState().shapes["shape-rect"].lineStyle).toBe("solid");
    expect(store.getState().shapes["shape-arrow"].startArrowhead).toBeUndefined();
    expect(store.getState().shapes["shape-arrow"].endArrowhead).toBe("vShape");
  });

  it("gives text and callouts their words' size and format, and the eraser native's size, whole marks", () => {
    const store = createStrokeStyleStore();
    applyPhonePlanStyles(
      styles(
        {
          text: { color: "#000000", widthPx: 0, fontSizePx: 24, textFormat: { bold: true, textAlign: "center" } },
          callout: { color: "#ef4444", widthPx: 2, fontSizePx: 14, textFormat: { borderWidth: 2, fillColor: "#ffffff" } },
        },
        { radiusPx: 16, mode: "entire" },
      ),
      store,
    );
    expect(store.getState().text).toMatchObject({ color: "#000000", widthPx: 24, textFormat: { bold: true, textAlign: "center" } });
    expect(store.getState().callout).toMatchObject({ color: "#ef4444", widthPx: 14 });
    expect(store.getState().callout.textFormat).toMatchObject({ borderWidth: 2, fillColor: "#ffffff" });
    expect(store.getState().eraser).toEqual({ radiusPx: 16, mode: "entire" });
  });

  it("skips a malformed tool look and keeps the rest", () => {
    const store = createStrokeStyleStore();
    const before = store.getState().pen;
    applyPhonePlanStyles(
      { tools: { pen: { color: 3, widthPx: "x" } as never, highlighter: { color: "#fde047", widthPx: 12 } }, eraser: { radiusPx: 8, mode: "partial" } },
      store,
    );
    expect(store.getState().pen).toEqual(before);
    expect(store.getState().highlighter.widthPx).toBe(12);
    expect(store.getState().eraser.mode).toBe("partial");
  });

  it("maps a text tool's look and a shape's look apart", () => {
    expect(strokeStyleOf("text", { color: "#111111", widthPx: 0, fontSizePx: 18 })).toMatchObject({ widthPx: 18 });
    expect(strokeStyleOf("shape-line", { color: "#111111", widthPx: 1.5 })).toMatchObject({ widthPx: 1.5, lineStyle: "solid" });
  });
});

describe("Stylus only, tools and page looks", () => {
  it("sets the web's stylusOnly from native's Annotate with", () => {
    applyPhonePlanPenOnly(true);
    expect(JSON.parse(window.localStorage.getItem("walkthru-draw-input")!)).toMatchObject({ stylusOnly: true });
    applyPhonePlanPenOnly(undefined);
    expect(JSON.parse(window.localStorage.getItem("walkthru-draw-input")!)).toMatchObject({ stylusOnly: true });
    applyPhonePlanPenOnly(false);
    expect(JSON.parse(window.localStorage.getItem("walkthru-draw-input")!)).toMatchObject({ stylusOnly: false });
  });

  it("runs Counter as Pan on the page and the measure tools as the web's own", () => {
    expect(pageToolOf("counter")).toBe("pan");
    expect(pageToolOf("measure-area")).toBe("measure-area");
    expect(pageToolOf("shape-rect")).toBe("shape-rect");
    // A name this page doesn't know pans, never runs as a web tool.
    expect(pageToolOf("laser-pointer" as never)).toBe("pan");
  });

  it("puts Dark pages, Thin PDF lines and Paper on <html>, and takes them off", () => {
    const html = document.documentElement;
    applyPhonePlanLook({ darkPages: true, thinLines: "medium", paper: "notebook" });
    expect(html.dataset.darkPages).toBe("on");
    expect(html.getAttribute("data-thin-lines")).toBe("medium");
    expect(html.getAttribute("data-paper-overlay")).toBe("notebook");
    expect(document.getElementById("walkthrough-thin-lines-defs")).not.toBeNull();

    applyPhonePlanLook({ darkPages: false });
    expect(html.dataset.darkPages).toBeUndefined();
    expect(html.getAttribute("data-thin-lines")).toBe("medium");

    applyPhonePlanLook({ darkPages: false, thinLines: "bogus" as never, paper: "none" });
    expect(html.hasAttribute("data-thin-lines")).toBe(false);
    expect(html.hasAttribute("data-paper-overlay")).toBe(false);
  });

  it("tells the docked selection bar how much of the foot native's pinned bar covers (KAL-962)", () => {
    applyPhonePlanLook({ darkPages: false, footInset: 62 });
    expect(phoneFootInset()).toBe(62);
    applyPhonePlanLook({ darkPages: false, footInset: -4 });
    expect(phoneFootInset()).toBe(0);
    applyPhonePlanLook({ darkPages: false, footInset: 70 });
    applyPhonePlanLook({ darkPages: false });
    expect(phoneFootInset()).toBe(70);
    applyPhonePlanLook({ darkPages: false, footInset: 0 });
    expect(phoneFootInset()).toBe(0);
  });
});

describe("the page a walk opens on", () => {
  const pages = [
    { key: "f:0", kind: "pdf" as const, floorId: "f", pageIndex: 0, sourcePageIndex: 0 },
    { key: "f:1", kind: "pdf" as const, floorId: "f", pageIndex: 1, sourcePageIndex: 1 },
  ];
  it("is native's page when the walk has it, else the first, else none", () => {
    expect(openingPageKey({ pageKey: "f:1", pages })).toBe("f:1");
    expect(openingPageKey({ pageKey: "f:9", pages })).toBe("f:0");
    expect(openingPageKey({ pageKey: null, pages })).toBe("f:0");
    expect(openingPageKey({ pages: [] })).toBeNull();
  });
});

describe("marks and taps", () => {
  it("finds a mark's middle from its points", () => {
    expect(markCenter({ points: [{ xPct: 0.1, yPct: 0.2 }, { xPct: 0.5, yPct: 0.6 }] })).toEqual({ xPct: 0.3, yPct: 0.4 });
    expect(markCenter({ points: [] })).toBeNull();
    expect(markCenter(null)).toBeNull();
  });

  it("sizes a tapped page as native's 100%: its width fits the screen", () => {
    const box = document.createElement("div");
    Object.defineProperty(box, "offsetWidth", { value: 1224 });
    Object.defineProperty(box, "offsetHeight", { value: 1584 });
    const viewport = document.createElement("div");
    Object.defineProperty(viewport, "clientWidth", { value: 390 });
    expect(tapSizeAtFit(box, viewport)).toEqual({ widthPx: 390, heightPx: 390 * 1584 / 1224 });
    const flat = document.createElement("div");
    expect(tapSizeAtFit(flat, viewport)).toBeNull();
  });
});
