// @vitest-environment jsdom

import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { StrokeLayer } from "./stroke-layer";
import { RULER_WIDTH, setRulerOn, setRulerPlace } from "../ruler";

const createAnnotationAction = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: (...args: unknown[]) => createAnnotationAction(...args),
  mutateSavedAnnotationsAction: vi.fn(),
}));

describe("StrokeLayer polyline and polygon", () => {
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
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function layer(activeTool: "shape-polyline" | "shape-polygon" | "shape-cloud" | "pen") {
    return (
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walkthrough-1", isActive: true }}
      >
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[
              {
                id: "floor-1",
                name: "Floor 1",
                level_index: 0,
                active_asset_id: null,
                floor_assets: [],
              },
            ]}
            pageCount={{ "floor-1": 1 }}
            activeTool={activeTool}
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>
    );
  }

  function renderLayer(activeTool: "shape-polyline" | "shape-polygon" | "shape-cloud" | "pen") {
    const view = render(layer(activeTool));
    return waitFor(() => {
      const element = document.querySelector<SVGSVGElement>(
        '[data-stroke-layer-page="floor-1:0"]',
      );
      expect(element).not.toBeNull();
      return element!;
    }).then((svg) => Object.assign(svg, { view }));
  }

  function click(svg: SVGSVGElement, x: number, y: number) {
    fireEvent.pointerDown(svg, { pointerId: 1, button: 0, clientX: x, clientY: y });
    fireEvent.pointerUp(svg, { pointerId: 1, button: 0, clientX: x, clientY: y });
  }

  it("adds a corner per click and saves straight ink on double-click", async () => {
    const svg = await renderLayer("shape-polyline");
    click(svg, 100, 100);
    click(svg, 400, 100);
    fireEvent.pointerMove(svg, { pointerId: 1, clientX: 600, clientY: 300 });
    expect(document.querySelector('[data-path-draft="shape-polyline"]')).not.toBeNull();
    expect(document.querySelectorAll("[data-path-corner]")).toHaveLength(2);
    expect(createAnnotationAction).not.toHaveBeenCalled();
    click(svg, 600, 300);
    click(svg, 600, 300);

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const input = createAnnotationAction.mock.calls[0]![0];
    expect(input.kind).toBe("pen");
    expect(input.stroke.shape).toEqual({ kind: "polyline" });
    expect(input.stroke.points).toEqual([
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.4, yPct: 0.2 },
      { xPct: 0.6, yPct: 0.6 },
    ]);
    expect(input.stroke.geometry).toEqual({
      type: "centerline",
      segments: [input.stroke.points],
    });
    expect(document.querySelector("[data-path-draft]")).toBeNull();
  });

  it("closes a polygon by clicking its first corner", async () => {
    const svg = await renderLayer("shape-polygon");
    click(svg, 100, 100);
    click(svg, 500, 100);
    click(svg, 500, 400);
    click(svg, 104, 102);

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const points = createAnnotationAction.mock.calls[0]![0].stroke.points;
    expect(points).toHaveLength(4);
    expect(points[0]).toEqual(points[3]);
  });

  it("dragging the Cloud tool draws a cloud box, as Survey does (#776)", async () => {
    const svg = await renderLayer("shape-cloud");
    fireEvent.pointerDown(svg, { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(svg, { pointerId: 1, clientX: 300, clientY: 200 });
    expect(document.querySelector("[data-cloud-box]")).not.toBeNull();
    fireEvent.pointerUp(svg, { pointerId: 1, button: 0, clientX: 500, clientY: 300 });

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const { stroke } = createAnnotationAction.mock.calls[0]![0];
    expect(stroke.lineStyle).toBe("cloud");
    expect(stroke.points).toEqual([
      { xPct: 0.1, yPct: 0.2 }, { xPct: 0.5, yPct: 0.2 }, { xPct: 0.5, yPct: 0.6 },
      { xPct: 0.1, yPct: 0.6 }, { xPct: 0.1, yPct: 0.2 },
    ]);
    expect(document.querySelector("[data-cloud-box], [data-path-draft]")).toBeNull();
  });

  it("clicking with the Cloud tool still adds corners", async () => {
    const svg = await renderLayer("shape-cloud");
    click(svg, 100, 100);
    click(svg, 500, 100);
    click(svg, 500, 400);
    expect(createAnnotationAction).not.toHaveBeenCalled();
    expect(document.querySelectorAll("[data-path-corner]")).toHaveLength(3);
    click(svg, 104, 102);
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
  });

  it("Escape drops the path, Backspace takes back a corner, Enter saves", async () => {
    const svg = await renderLayer("shape-polyline");
    click(svg, 100, 100);
    click(svg, 300, 100);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.querySelector("[data-path-draft]")).toBeNull();

    click(svg, 100, 100);
    click(svg, 300, 100);
    click(svg, 300, 300);
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(document.querySelectorAll("[data-path-corner]")).toHaveLength(2);
    fireEvent.keyDown(window, { key: "Enter" });

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    expect(createAnnotationAction.mock.calls[0]![0].stroke.points).toHaveLength(2);
  });

  it("a pinch leaves no corner behind and keeps the corners already placed", async () => {
    const svg = await renderLayer("shape-polyline");
    const press = (pointerId: number, x: number, isPrimary: boolean) =>
      fireEvent.pointerDown(svg, {
        pointerId, pointerType: "touch", isPrimary, button: 0, clientX: x, clientY: 100,
      });
    const cancel = (pointerId: number) =>
      fireEvent.pointerCancel(svg, { pointerId, pointerType: "touch" });

    press(1, 100, true);
    cancel(1);
    press(2, 500, false);
    cancel(2);
    expect(document.querySelectorAll("[data-path-corner]")).toHaveLength(0);

    click(svg, 100, 100);
    click(svg, 400, 100);
    press(1, 700, true);
    cancel(1);
    press(2, 900, false);
    expect(document.querySelectorAll("[data-path-corner]")).toHaveLength(2);
  });

  it("keeps an open path when the user switches tools", async () => {
    const svg = await renderLayer("shape-polyline");
    click(svg, 100, 100);
    click(svg, 500, 300);
    svg.view.rerender(layer("pen"));
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    expect(createAnnotationAction.mock.calls[0]![0].stroke.points).toHaveLength(2);
  });

  it("runs a pen line along the ruler's edge", async () => {
    setRulerPlace({ cx: 500, cy: 250, angle: 0, length: 600 });
    setRulerOn(true);
    try {
      const svg = await renderLayer("pen");
      const edgeY = 250 - RULER_WIDTH / 2;
      fireEvent.pointerDown(svg, { pointerId: 1, button: 0, clientX: 300, clientY: edgeY - 8 });
      fireEvent.pointerMove(svg, { pointerId: 1, clientX: 400, clientY: edgeY - 20 });
      fireEvent.pointerMove(svg, { pointerId: 1, clientX: 500, clientY: edgeY - 3 });
      fireEvent.pointerUp(svg, { pointerId: 1, button: 0, clientX: 500, clientY: edgeY - 3 });
      await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
      const points = createAnnotationAction.mock.calls[0]![0].stroke.points as Array<{
        xPct: number;
        yPct: number;
      }>;
      expect(points.length).toBeGreaterThan(1);
      for (const point of points) expect(point.yPct).toBeCloseTo(edgeY / 500, 5);
    } finally {
      setRulerOn(false);
      setRulerPlace(null);
    }
  });
});
