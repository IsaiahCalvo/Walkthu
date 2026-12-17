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

function mount() {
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
        return { promise: Promise.resolve(doc), destroy: () => undefined };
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
});
