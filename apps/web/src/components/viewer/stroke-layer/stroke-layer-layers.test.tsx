// @vitest-environment jsdom

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerModeProvider } from "../viewer-mode";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { StrokeLayer } from "./stroke-layer";
import { resetLayersStore } from "../layers/layers-store";

vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: vi.fn(),
  mutateSavedAnnotationsAction: vi.fn(),
}));
vi.mock("@/lib/release-channel", () => ({ isWebFeatureOn: (key: string) => key === "layers" }));
vi.mock("@/app/actions/annotation-layer-actions", () => ({
  loadAnnotationLayersAction: async () => ({
    ok: true,
    layers: {
      layers: [
        { id: "default", name: "Default layer", visible: true },
        { id: "layer-1", name: "Layer 1", visible: false },
      ],
      pdfOpacity: 0.25,
    },
    revision: 1,
  }),
  saveAnnotationLayersAction: vi.fn(),
}));

const line = [
  { xPct: 0.1, yPct: 0.2 },
  { xPct: 0.8, yPct: 0.7 },
];
const mark = (id: string, layerId?: string) => ({
  id,
  walkthrough_id: "walkthrough-1",
  floor_id: "floor-1",
  pageIndex: 0,
  kind: "pen" as const,
  stroke: {
    points: line,
    geometry: { type: "centerline" as const, segments: [line] },
    color: "#000000",
    opacity: 1,
    widthPx: 2,
    ...(layerId ? { layerId } : {}),
  },
  updated_at: "2026-11-16T00:00:00.000Z",
});

describe("StrokeLayer layers", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          this.callback(
            [{ isIntersecting: true, target } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
        }
        disconnect() {}
      },
    );
    vi.stubGlobal("CSS", { escape: (value: string) => value });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 1_000,
      bottom: 500,
      width: 1_000,
      height: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    window.localStorage.clear();
    resetLayersStore();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.documentElement.style.removeProperty("--walkthru-pdf-content-opacity");
  });

  it("hides marks on a hidden layer and fades the page", async () => {
    const shown = "11111111-1111-4111-8111-111111111111";
    const hidden = "22222222-2222-4222-8222-222222222222";
    const orphan = "33333333-3333-4333-8333-333333333333";
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool="select"
            annotationsByPage={{
              "floor-1:0": [mark(shown), mark(hidden, "layer-1"), mark(orphan, "deleted-layer")],
            }}
          />
        </div>
      </ViewerActiveStateProvider>,
    );
    await waitFor(() => {
      expect(document.querySelector(`[data-annotation-id="${hidden}"]`)).toBeNull();
      expect(document.documentElement.style.getPropertyValue("--walkthru-pdf-content-opacity")).toBe("0.25");
    });
    expect(document.querySelector(`[data-annotation-id="${shown}"]`)).not.toBeNull();
    // A mark whose layer was deleted falls back to the default layer.
    expect(document.querySelector(`[data-annotation-id="${orphan}"]`)).not.toBeNull();
  });

  it.each([
    ["a locked document (KAL-1001)", { locked: true }],
    ["a document a Viewer invite shared (KAL-1018)", { invite: true }],
  ])("loads the saved marks of %s, and keeps a hidden layer hidden", async (_name, why) => {
    const shown = "11111111-1111-4111-8111-111111111111";
    const hidden = "22222222-2222-4222-8222-222222222222";
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ annotations: [mark(shown), mark(hidden, "layer-1")] })));
    render(
      <ViewerModeProvider value={{ mode: "readonly", ...why }}>
        <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
          <div data-testid="viewer-viewport">
            <div data-page-key="floor-1:0" />
            <StrokeLayer
              walkthroughId="walkthrough-1"
              floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
              pageCount={{ "floor-1": 1 }}
              activeTool="select"
              annotationsByPage={{}}
            />
          </div>
        </ViewerActiveStateProvider>
      </ViewerModeProvider>,
    );
    await waitFor(() => {
      expect(document.querySelector(`[data-annotation-id="${shown}"]`)).not.toBeNull();
      expect(document.querySelector(`[data-annotation-id="${hidden}"]`)).toBeNull();
    });
  });
});
