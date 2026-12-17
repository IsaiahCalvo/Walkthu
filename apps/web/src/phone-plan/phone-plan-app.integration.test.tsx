// @vitest-environment jsdom
// The phone plan page with Survey's real page engine (vendor/survey-viewer),
// Walkthru's real Node and mark layers and the real bridge: native's
// walk.open lays the floor out, each page gets its Walkthru page box, the
// Nodes land on their pages, and a tap on a Node goes to native. jsdom
// draws nothing, so this checks the wiring, not the pixels.

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  encodeBridgeMessage,
  parseWebToNative,
  type WalkOpenPayload,
  type WebToNativeMessage,
} from "@walkthrough/shared";
import { sheetViewport, type PdfDocLike, type PdfPageLike } from "@/components/viewer/survey-engine/sheet-document";
import { getStrokeStyleStore } from "@/components/viewer/stroke-layer/stroke-style-store";
import { requestOpenComments } from "@/components/viewer/comments/comments-store";
import { MEASURE_SET_SCALE_EVENT } from "@/components/viewer/stroke-layer/measure-tool";
import { PROPERTIES_APPLY_EVENT } from "@/components/viewer/properties-panel/properties-panel-store";
import { ADD_MARK_EVENT } from "@/components/viewer/stroke-layer/add-mark-request";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { SELECT_MODE_STORAGE_KEY } from "@/vendor/survey-selection/selectModes";
import { createPhonePlanBridge, setPhonePlanBridgeForTests, type PhonePlanBridge } from "./bridge";
import { PhonePlanApp, type PhonePlanEngine } from "./phone-plan-app";

function pdf(sizes: Array<{ width: number; height: number }>): PdfDocLike & { destroy: () => Promise<void> } {
  const pages = sizes.map((size, index): PdfPageLike => {
    const page: PdfPageLike = {
      pageNumber: index + 1,
      rotate: 0,
      getViewport: ({ scale, rotation = page.rotate }) => sheetViewport(size.width, size.height, { scale, rotation }),
      render: () => ({ promise: Promise.resolve(), cancel() {} }),
      streamTextContent: () => new ReadableStream({ start: (controller) => controller.close() }),
      getTextContent: async () => ({ items: [], styles: {} }),
      cleanup: () => true,
    };
    return page;
  });
  return { numPages: pages.length, getPage: (n) => Promise.resolve(pages[n - 1]!), destroy: async () => {} };
}

class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
vi.stubGlobal("ResizeObserver", NoopObserver);
vi.stubGlobal("IntersectionObserver", NoopObserver);
if (!window.matchMedia) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
}

afterEach(() => {
  cleanup();
  setPhonePlanBridgeForTests(null);
});

const WALK = "7f1c2f6e-3a1b-4c5d-8e9f-0a1b2c3d4e5f";
const FLOOR = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";

function walkOpen(): WalkOpenPayload {
  return {
    walkthroughId: WALK,
    floorId: FLOOR,
    pages: [
      { key: `${FLOOR}:0`, kind: "pdf", floorId: FLOOR, pageIndex: 0, sourcePageIndex: 0 },
      { key: `${FLOOR}:1`, kind: "pdf", floorId: FLOOR, pageIndex: 1, sourcePageIndex: 1 },
    ],
    source: { pdfUrl: "file:///plans/floor/source.pdf", assetId: "asset-1" },
    nodes: [
      { id: "node-a", floorId: FLOOR, pageIndex: 0, xPct: 0.25, yPct: 0.5, title: "C-1", nodeTypeId: null, updatedAt: "t" },
      { id: "node-b", floorId: FLOOR, pageIndex: 1, xPct: 0.5, yPct: 0.5, title: "C-2", nodeTypeId: null, updatedAt: "t" },
    ],
    nodeTypes: [],
    marks: [],
    tool: "select",
    nodeTypeId: null,
  };
}

function mount({ hold = false }: { hold?: boolean } = {}) {
  const sent: WebToNativeMessage[] = [];
  const host: NonNullable<Parameters<typeof createPhonePlanBridge>[0]> = {
    ReactNativeWebView: { postMessage: (raw) => sent.push(parseWebToNative(raw)!) },
  };
  const bridge: PhonePlanBridge = createPhonePlanBridge(host);
  setPhonePlanBridgeForTests(bridge);
  const opened: Array<Record<string, unknown>> = [];
  const doc = pdf([
    { width: 612, height: 792 },
    { width: 792, height: 612 },
  ]);
  const engine: PhonePlanEngine = {
    pdfjs: {
      getDocument: (params) => {
        opened.push(params);
        // hold: the PDF never opens, so the engine never lays a page out.
        return { promise: hold ? new Promise<never>(() => undefined) : Promise.resolve(doc), destroy: () => undefined };
      },
      GlobalWorkerOptions: { workerSrc: "" },
      version: "test",
    },
    assetOptions: () => ({ standardFontDataUrl: "fonts/" }),
  };
  const view = render(<PhonePlanApp bridge={bridge} engine={engine} build="test" />);
  return { sent, bridge, host, opened, view };
}

describe("the phone plan page", () => {
  it("says ready, opens native's floor on the engine and puts its Nodes on their pages", async () => {
    const { sent, host, opened } = mount();
    expect(sent[0]).toMatchObject({ type: "ready", payload: { bridgeVersion: 1, engine: "survey", build: "test" } });
    expect(document.querySelector('[data-phone-plan-state="waiting"]')).not.toBeNull();

    await act(async () => {
      host.__walkthruPhonePlan!.receive(encodeBridgeMessage("walk.open", walkOpen()));
    });
    await waitFor(() => expect(sent.some((m) => m.type === "walk.opened")).toBe(true));
    expect(sent.find((m) => m.type === "walk.opened")?.payload).toEqual({ floorId: FLOOR, pageCount: 2 });
    // A file on the phone is read whole, with the engine's own font folders.
    expect(opened[0]).toMatchObject({
      url: "file:///plans/floor/source.pdf",
      disableRange: true,
      disableStream: true,
      standardFontDataUrl: "fonts/",
    });

    await waitFor(() => expect(document.querySelectorAll("[data-survey-engine-page]")).toHaveLength(2));
    const first = document.querySelector<HTMLElement>(`[data-page-key="${FLOOR}:0"]`)!;
    expect(first).toHaveAttribute("data-pdf-asset-id", "asset-1");
    await waitFor(() => expect(document.querySelector('[data-pin-id="node-a"]')).not.toBeNull());
    expect(first.querySelector('[data-pin-id="node-a"]')).not.toBeNull();
    expect(document.querySelector(`[data-page-key="${FLOOR}:1"] [data-pin-id="node-b"]`)).not.toBeNull();
    expect(sent.some((m) => m.type === "view.changed")).toBe(true);
  });

  it("tells native about a tap on a Node, and follows native's tool and Node list", async () => {
    const { sent, host } = mount();
    await act(async () => {
      host.__walkthruPhonePlan!.receive(encodeBridgeMessage("walk.open", walkOpen()));
    });
    await waitFor(() => expect(document.querySelector('[data-pin-id="node-a"]')).not.toBeNull());
    const pin = document.querySelector<HTMLElement>('[data-pin-id="node-a"]')!;
    await act(async () => {
      fireEvent.click(pin);
    });
    await waitFor(() => expect(sent.some((m) => m.type === "node.tap")).toBe(true));
    expect(sent.find((m) => m.type === "node.tap")?.payload).toEqual({ nodeId: "node-a" });

    await act(async () => {
      host.__walkthruPhonePlan!.receive(
        encodeBridgeMessage("nodes.set", { floorId: FLOOR, nodes: walkOpen().nodes.slice(1) }),
      );
    });
    await waitFor(() => expect(document.querySelector('[data-pin-id="node-a"]')).toBeNull());
    expect(document.querySelector('[data-pin-id="node-b"]')).not.toBeNull();

    await act(async () => {
      host.__walkthruPhonePlan!.receive(encodeBridgeMessage("tool.set", { tool: "place-node" }));
    });
    await waitFor(() =>
      expect(document.querySelector("[data-testid='viewer-viewport']")).toHaveAttribute("data-interaction-mode", "place-node"),
    );
  });

  it("streams a signed link in ranges even though the page itself runs from a file", async () => {
    const { host, opened } = mount();
    const link = "https://project.supabase.co/storage/v1/object/sign/a.pdf?token=t";
    await act(async () => {
      host.__walkthruPhonePlan!.receive(
        encodeBridgeMessage("walk.open", { ...walkOpen(), source: { pdfUrl: link, assetId: "asset-1" } }),
      );
    });
    await waitFor(() => expect(opened).toHaveLength(1));
    expect(opened[0]).toMatchObject({ url: link, disableRange: false, disableStream: false });
  });

  it("keeps Place Node, and only Place Node, when marks are view only", async () => {
    const { host } = mount();
    await act(async () => {
      host.__walkthruPhonePlan!.receive(encodeBridgeMessage("walk.open", { ...walkOpen(), tool: "pen", readOnly: true }));
    });
    const viewport = () => document.querySelector("[data-testid='viewer-viewport']");
    await waitFor(() => expect(viewport()).toHaveAttribute("data-interaction-mode", "Pan"));
    await act(async () => {
      host.__walkthruPhonePlan!.receive(encodeBridgeMessage("tool.set", { tool: "place-node" }));
    });
    await waitFor(() => expect(viewport()).toHaveAttribute("data-interaction-mode", "place-node"));
  });

  it("says what went wrong when the floor's PDF isn't there", async () => {
    const { sent, host } = mount();
    await act(async () => {
      host.__walkthruPhonePlan!.receive(
        encodeBridgeMessage("walk.open", { ...walkOpen(), source: { pdfUrl: null, assetId: "asset-1" } }),
      );
    });
    await waitFor(() => expect(document.querySelector('[data-phone-plan-state="failed"]')).not.toBeNull());
    expect(sent.find((m) => m.type === "error")?.payload).toMatchObject({ fatal: true });
  });

  describe("the tools round", () => {
    async function opened(extra: Partial<WalkOpenPayload> = {}) {
      const harness = mount();
      await act(async () => {
        harness.host.__walkthruPhonePlan!.receive(encodeBridgeMessage("walk.open", { ...walkOpen(), ...extra }));
      });
      await waitFor(() => expect(document.querySelectorAll("[data-survey-engine-page]")).toHaveLength(2));
      return harness;
    }
    const receive = async (harness: ReturnType<typeof mount>, type: string, payload: unknown) => {
      await act(async () => {
        harness.host.__walkthruPhonePlan!.receive(encodeBridgeMessage(type, payload));
      });
    };

    afterEach(() => {
      const html = document.documentElement;
      delete html.dataset.darkPages;
      html.removeAttribute("data-thin-lines");
      html.removeAttribute("data-paper-overlay");
    });

    it("opens with native's page looks, palette and Stylus only, and follows their changes", async () => {
      const harness = await opened({
        darkPages: true,
        thinLines: "thin",
        paper: "graph-quarter-in",
        penOnly: true,
        styles: { tools: { pen: { color: "#ef4444", widthPx: 6 } }, eraser: { radiusPx: 20, mode: "entire" } },
      });
      const html = document.documentElement;
      expect(html.dataset.darkPages).toBe("on");
      expect(html.getAttribute("data-thin-lines")).toBe("thin");
      expect(html.getAttribute("data-paper-overlay")).toBe("graph-quarter-in");
      expect(getStrokeStyleStore().getState().pen).toMatchObject({ color: "#ef4444", widthPx: 6 });
      expect(getStrokeStyleStore().getState().eraser).toEqual({ radiusPx: 20, mode: "entire" });
      expect(JSON.parse(window.localStorage.getItem("walkthru-draw-input")!)).toMatchObject({ stylusOnly: true });

      await receive(harness, "look.set", { darkPages: false, thinLines: "off", paper: "none" });
      expect(html.dataset.darkPages).toBeUndefined();
      expect(html.hasAttribute("data-thin-lines")).toBe(false);
      expect(html.hasAttribute("data-paper-overlay")).toBe(false);

      await receive(harness, "style.set", { tools: { pen: { color: "#22c55e", widthPx: 2 } }, eraser: { radiusPx: 6, mode: "entire" } });
      expect(getStrokeStyleStore().getState().pen).toMatchObject({ color: "#22c55e", widthPx: 2 });
      await receive(harness, "tool.set", { tool: "pen", penOnly: false });
      expect(JSON.parse(window.localStorage.getItem("walkthru-draw-input")!)).toMatchObject({ stylusOnly: false });
    });

    it("runs the measure tools as the web's, and native's Page scale as the web's Set scale", async () => {
      const harness = await opened({ tool: "measure-area" });
      const viewport = () => document.querySelector("[data-testid='viewer-viewport']");
      await waitFor(() => expect(viewport()).toHaveAttribute("data-interaction-mode", "measure-area"));
      const asked = vi.fn();
      window.addEventListener(MEASURE_SET_SCALE_EVENT, asked);
      await receive(harness, "measure.setScale", {});
      window.removeEventListener(MEASURE_SET_SCALE_EVENT, asked);
      expect(asked).toHaveBeenCalledTimes(1);
      // "Draw a line" in the prompt arms Length.
      await act(async () => {
        (asked.mock.calls[0]![0] as CustomEvent<{ armLength: () => void }>).detail.armLength();
      });
      await waitFor(() => expect(viewport()).toHaveAttribute("data-interaction-mode", "measure-length"));
    });

    it("sends a mark's Comment to native's comments sheet", async () => {
      const harness = await opened();
      await act(async () => {
        requestOpenComments({ walkthroughId: WALK, annotationId: "mark-1", floorId: FLOOR, pageIndex: 1 });
        requestOpenComments({ walkthroughId: "another", annotationId: "mark-2", floorId: FLOOR, pageIndex: 0 });
      });
      const comments = harness.sent.filter((m) => m.type === "mark.comment");
      expect(comments.map((m) => m.payload)).toEqual([{ annotationId: "mark-1", floorId: FLOOR, pageIndex: 1 }]);
    });

    it("picks a mark from native's Annotations list", async () => {
      const mark = {
        id: "mark-1",
        floorId: FLOOR,
        pageIndex: 1,
        kind: "pen" as const,
        stroke: { points: [{ xPct: 0.2, yPct: 0.2 }, { xPct: 0.4, yPct: 0.6 }], color: "#000000", widthPx: 2 },
        revision: 1,
        updatedAt: "t",
      };
      const harness = await opened({ tool: "pen", marks: [mark] });
      const picked = vi.fn();
      const stop = addWalkthroughEventListener("walkthrough.annotations.selection.changed", (event) => picked(event.detail));
      await receive(harness, "view.focusMark", { annotationId: "mark-1" });
      await waitFor(() => expect(picked).toHaveBeenCalledWith({ walkthroughId: WALK, annotationIds: ["mark-1"] }));
      stop();
      expect(document.querySelector("[data-testid='viewer-viewport']")).toHaveAttribute("data-interaction-mode", "select");
    });

    it("picks several marks with the Select tool's lasso on native's Select multiple marks", async () => {
      const harness = await opened({ tool: "pen" });
      await receive(harness, "select.multiple", {});
      const viewport = () => document.querySelector("[data-testid='viewer-viewport']");
      await waitFor(() => expect(viewport()).toHaveAttribute("data-interaction-mode", "select"));
      // For this pick only: the device keeps its own Select mode.
      expect(window.localStorage.getItem(SELECT_MODE_STORAGE_KEY)).not.toBe("lasso");
      await receive(harness, "tool.set", { tool: "select" });
      expect(window.localStorage.getItem(SELECT_MODE_STORAGE_KEY)).not.toBe("lasso");
    });

    it("keeps its tool when native sends one this page doesn't know", async () => {
      const harness = await opened({ tool: "pen" });
      const viewport = () => document.querySelector("[data-testid='viewer-viewport']");
      await waitFor(() => expect(viewport()).toHaveAttribute("data-interaction-mode", "pen"));
      await receive(harness, "tool.set", { tool: "laser-pointer" });
      expect(viewport()).toHaveAttribute("data-interaction-mode", "pen");
    });

    it("knows the page in view from the moment the walk opens", async () => {
      const harness = mount({ hold: true });
      await act(async () => {
        harness.host.__walkthruPhonePlan!.receive(encodeBridgeMessage("walk.open", { ...walkOpen(), pageKey: `${FLOOR}:1` }));
      });
      // Before the engine has laid out a page or said which is in view.
      expect(harness.sent.some((m) => m.type === "view.changed")).toBe(false);
      expect(document.querySelector("[data-testid='viewer-viewport']")).toHaveAttribute("data-active-page-key", `${FLOOR}:1`);
    });

    it("saves native's Counter number as one of the page's own new marks", async () => {
      const harness = await opened();
      const added = vi.fn();
      window.addEventListener(ADD_MARK_EVENT, added);
      const stroke = { points: [{ xPct: 0.4, yPct: 0.4 }], color: "#000000", widthPx: 2, text: { kind: "text", value: "#1", fontSizePx: 21 } };
      await receive(harness, "marks.add", { floorId: FLOOR, pageIndex: 1, kind: "pen", stroke });
      await receive(harness, "marks.add", { floorId: FLOOR, pageIndex: 1, kind: "pen", stroke: null });
      window.removeEventListener(ADD_MARK_EVENT, added);
      expect(added).toHaveBeenCalledTimes(1);
      expect((added.mock.calls[0]![0] as CustomEvent).detail).toEqual({
        walkthroughId: WALK,
        floorId: FLOOR,
        pageIndex: 1,
        kind: "pen",
        stroke,
      });
    });

    it("tells native which marks are picked, and saves native's strip change to the picked mark", async () => {
      const harness = await opened();
      await act(async () => {
        dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", { walkthroughId: WALK, annotationIds: ["m1"] });
        dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", { walkthroughId: WALK, annotationIds: ["m1"] });
        dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", { walkthroughId: "another", annotationIds: ["x"] });
        dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", { walkthroughId: WALK, annotationIds: [] });
      });
      expect(harness.sent.filter((m) => m.type === "marks.selected").map((m) => m.payload)).toEqual([
        { annotationIds: ["m1"] },
        { annotationIds: [] },
      ]);
      const applied = vi.fn();
      window.addEventListener(PROPERTIES_APPLY_EVENT, applied);
      const stroke = { points: [{ xPct: 0.1, yPct: 0.1 }], color: "#ef4444", widthPx: 4 };
      await receive(harness, "marks.restyle", { annotationId: "m1", stroke });
      window.removeEventListener(PROPERTIES_APPLY_EVENT, applied);
      expect((applied.mock.calls[0]![0] as CustomEvent).detail).toEqual({
        walkthroughId: WALK,
        changes: [{ annotationId: "m1", stroke, paintOnly: true }],
      });
    });

    it("gives a light tap when a held finger opens a mark's menu", async () => {
      const harness = await opened();
      const menu = document.createElement("div");
      menu.setAttribute("data-canvas-menu", "");
      menu.setAttribute("data-touch-menu", "");
      await act(async () => {
        document.body.appendChild(menu);
      });
      await waitFor(() => expect(harness.sent.some((m) => m.type === "haptic")).toBe(true));
      expect(harness.sent.find((m) => m.type === "haptic")?.payload).toEqual({ kind: "light" });
      menu.remove();
    });

    it("pans for Counter and sends a tap on a page to native with the page's size at native's 100%", async () => {
      const harness = await opened({ tool: "counter" });
      const viewport = document.querySelector<HTMLElement>("[data-testid='viewer-viewport']")!;
      expect(viewport).toHaveAttribute("data-interaction-mode", "counter");
      const page = document.querySelector<HTMLElement>(`[data-page-key="${FLOOR}:1"]`)!;
      Object.defineProperty(page, "offsetWidth", { configurable: true, value: 792 });
      Object.defineProperty(page, "offsetHeight", { configurable: true, value: 612 });
      Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 396 });
      page.getBoundingClientRect = () => ({ left: 0, top: 0, right: 792, bottom: 612, width: 792, height: 612, x: 0, y: 0, toJSON() {} });
      const elementFromPoint = document.elementFromPoint;
      document.elementFromPoint = () => page;
      try {
        fireEvent.pointerDown(viewport, { pointerId: 1, isPrimary: true, clientX: 396, clientY: 153 });
        fireEvent.pointerUp(viewport, { pointerId: 1, isPrimary: true, clientX: 398, clientY: 154 });
        // A drag is a pan, not a count.
        fireEvent.pointerDown(viewport, { pointerId: 2, isPrimary: true, clientX: 100, clientY: 100 });
        fireEvent.pointerUp(viewport, { pointerId: 2, isPrimary: true, clientX: 200, clientY: 100 });
      } finally {
        document.elementFromPoint = elementFromPoint;
      }
      document.elementFromPoint = () => page;
      try {
        // A short pinch is never a tap: a second finger drops it, whether its
        // pointer reaches the page or only its touch does, and so does a cancel.
        fireEvent.pointerDown(viewport, { pointerId: 3, isPrimary: true, clientX: 396, clientY: 153 });
        fireEvent.pointerDown(viewport, { pointerId: 4, isPrimary: false, clientX: 420, clientY: 160 });
        fireEvent.pointerUp(viewport, { pointerId: 4, isPrimary: false, clientX: 420, clientY: 160 });
        fireEvent.pointerUp(viewport, { pointerId: 3, isPrimary: true, clientX: 396, clientY: 153 });
        fireEvent.pointerDown(viewport, { pointerId: 5, isPrimary: true, clientX: 396, clientY: 153 });
        fireEvent.touchStart(viewport, { touches: [{ clientX: 396, clientY: 153 }, { clientX: 420, clientY: 160 }] });
        fireEvent.pointerUp(viewport, { pointerId: 5, isPrimary: true, clientX: 396, clientY: 153 });
        fireEvent.pointerDown(viewport, { pointerId: 6, isPrimary: true, clientX: 396, clientY: 153 });
        fireEvent.pointerCancel(viewport, { pointerId: 6, isPrimary: true });
        fireEvent.pointerUp(viewport, { pointerId: 6, isPrimary: true, clientX: 396, clientY: 153 });
      } finally {
        document.elementFromPoint = elementFromPoint;
      }
      const taps = harness.sent.filter((m) => m.type === "page.tap");
      expect(taps).toHaveLength(1);
      expect(taps[0]!.payload).toMatchObject({ floorId: FLOOR, pageIndex: 1, widthPx: 396, heightPx: 306 });
      const tap = taps[0]!.payload as { xPct: number; yPct: number };
      expect(tap.xPct).toBeCloseTo(398 / 792, 3);
      expect(tap.yPct).toBeCloseTo(154 / 612, 3);
    });
  });
});
