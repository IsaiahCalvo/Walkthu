// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { StrokeLayer } from "./stroke-layer";
import { getStrokeStyleStore } from "./stroke-style-store";

const flags = vi.hoisted(() => new Set<string>());
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

const createAnnotationAction = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: (...args: unknown[]) => createAnnotationAction(...args),
  mutateSavedAnnotationsAction: vi.fn(),
}));

// Nightly "suite-match": a line or arrow is drawn at its Opacity pill's
// value, a shape at its Border opacity (suite-opacity.ts withDrawnOpacity);
// flag off, at 100% as before.
describe("StrokeLayer drawn opacity (suite-match)", () => {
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
    createAnnotationAction.mockResolvedValue({
      ok: true,
      annotation: {
        id: "11111111-1111-4111-8111-111111111111",
        walkthroughId: "walkthrough-1",
        floorId: "floor-1",
        pageIndex: 0,
        kind: "pen",
        stroke: {
          points: [
            { xPct: 0.1, yPct: 0.2 },
            { xPct: 0.8, yPct: 0.7 },
          ],
          geometry: {
            type: "centerline",
            segments: [[
              { xPct: 0.1, yPct: 0.2 },
              { xPct: 0.8, yPct: 0.7 },
            ]],
          },
          color: "#000000",
          opacity: 1,
          widthPx: 2,
        },
        revision: 1,
        updatedAt: "2026-07-14T00:00:00.000Z",
      },
    });
  });

  afterEach(() => {
    cleanup();
    flags.clear();
    getStrokeStyleStore().setToolStyle("shape-line", { opacity: 1 });
    getStrokeStyleStore().setToolStyle("shape-arrow", { opacity: 1 });
    getStrokeStyleStore().setToolStyle("shape-rect", { opacity: 1 });
    getStrokeStyleStore().setToolStyle("shape-polygon", { opacity: 1 });
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  type DrawTool = "shape-line" | "shape-arrow" | "shape-rect" | "shape-polygon" | "shape-polyline";

  async function mount(tool: DrawTool) {
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool={tool}
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>,
    );
    // useWebFeatureOn reads the flag after a microtask.
    await act(async () => {
      await Promise.resolve();
    });
    return waitFor(() => {
      const element = document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]');
      expect(element).not.toBeNull();
      return element!;
    });
  }

  async function drawWith(tool: DrawTool) {
    const svg = await mount(tool);
    fireEvent.pointerDown(svg, { pointerId: 4, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(svg, { pointerId: 4, clientX: 800, clientY: 350 });
    fireEvent.pointerUp(svg, { pointerId: 4, clientX: 800, clientY: 350 });
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    return createAnnotationAction.mock.calls[0]![0];
  }

  it.each(["shape-line", "shape-arrow"] as const)("saves a %s at the tool's opacity", async (tool) => {
    flags.add("suite-match");
    getStrokeStyleStore().setToolStyle(tool, { opacity: 0.5 });
    const input = await drawWith(tool);
    expect(input.stroke.opacity).toBe(0.5);
    expect(input.stroke.shape.kind).toBe("line");
  });

  it("saves the line at 100% with the flag off, as before", async () => {
    getStrokeStyleStore().setToolStyle("shape-line", { opacity: 0.5 });
    const input = await drawWith("shape-line");
    expect(input.stroke.opacity).toBe(1);
  });

  function click(svg: SVGSVGElement, x: number, y: number) {
    fireEvent.pointerDown(svg, { pointerId: 1, button: 0, clientX: x, clientY: y });
    fireEvent.pointerUp(svg, { pointerId: 1, button: 0, clientX: x, clientY: y });
  }

  it("saves a rectangle at its Border opacity", async () => {
    flags.add("suite-match");
    getStrokeStyleStore().setToolStyle("shape-rect", { opacity: 0.75 });
    const input = await drawWith("shape-rect");
    expect(input.stroke.shape.kind).toBe("rect");
    expect(input.stroke.opacity).toBe(0.75);
  });

  it("saves a polygon at its Border opacity, and a polyline at its Opacity", async () => {
    flags.add("suite-match");
    getStrokeStyleStore().setToolStyle("shape-polygon", { opacity: 0.25 });
    let svg = await mount("shape-polygon");
    click(svg, 100, 100);
    click(svg, 500, 100);
    click(svg, 500, 400);
    click(svg, 104, 102);
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    expect(createAnnotationAction.mock.calls[0]![0].stroke.opacity).toBe(0.25);

    cleanup();
    createAnnotationAction.mockClear();
    getStrokeStyleStore().setToolStyle("shape-polyline", { opacity: 0.25 });
    svg = await mount("shape-polyline");
    click(svg, 100, 100);
    click(svg, 400, 100);
    click(svg, 400, 100);
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    expect(createAnnotationAction.mock.calls[0]![0].stroke.opacity).toBe(0.25);
    getStrokeStyleStore().setToolStyle("shape-polyline", { opacity: 1 });
  });

  it("saves shapes at 100% with the flag off, as before", async () => {
    getStrokeStyleStore().setToolStyle("shape-rect", { opacity: 0.5 });
    const input = await drawWith("shape-rect");
    expect(input.stroke.opacity).toBe(1);
  });
});
