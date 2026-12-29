// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { StrokeLayer } from "./stroke-layer";
import { MEASURE_SET_SCALE_EVENT } from "./measure-tool";
import { scaleFromPreset } from "@/lib/measure/measure-scale";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";

const createAnnotationAction = vi.fn();
const mutateSavedAnnotationsAction = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: (...args: unknown[]) => createAnnotationAction(...args),
  mutateSavedAnnotationsAction: (...args: unknown[]) => mutateSavedAnnotationsAction(...args),
}));

describe("StrokeLayer measure tools", () => {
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

  // A 36" x 24" sheet drawn 1000 x 500 px on screen (see the mocked rect).
  function layer(
    activeTool: "measure-length" | "measure-area" | "measure-perimeter" | "measure-angle",
    annotations: AnnotationRecord[] = [],
    pages = 1,
  ) {
    return (
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walkthrough-1", isActive: true }}
      >
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" data-page-width-pt={36 * 72} data-page-height-pt={24 * 72} />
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
            pageCount={{ "floor-1": pages }}
            activeTool={activeTool}
            annotationsByPage={{ "floor-1:0": annotations }}
          />
        </div>
      </ViewerActiveStateProvider>
    );
  }

  async function renderLayer(...args: Parameters<typeof layer>) {
    render(layer(...args));
    return waitFor(() => {
      const element = document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]');
      expect(element).not.toBeNull();
      return element!;
    });
  }

  function click(svg: SVGSVGElement, x: number, y: number) {
    fireEvent.pointerDown(svg, { pointerId: 1, button: 0, clientX: x, clientY: y });
    fireEvent.pointerUp(svg, { pointerId: 1, button: 0, clientX: x, clientY: y });
  }

  const quarter = scaleFromPreset("1/4")!;
  function savedMeasurement(id: string, scale = quarter): AnnotationRecord {
    const points = [{ xPct: 0.1, yPct: 0.8 }, { xPct: 0.3, yPct: 0.8 }];
    return {
      id,
      walkthrough_id: "walkthrough-1",
      floor_id: "floor-1",
      pageIndex: 0,
      kind: "pen",
      stroke: {
        points,
        geometry: { type: "centerline", segments: [points] },
        color: "#000000",
        opacity: 1,
        widthPx: 2,
        shape: { kind: "line" },
        measure: { kind: "length", scale },
      },
      revision: 1,
      updated_at: "2026-11-01T00:00:00.000Z",
    };
  }

  it("opens Page scale immediately and calibrates from a drawn line", async () => {
    const svg = await renderLayer("measure-length");
    fireEvent(window, new CustomEvent(MEASURE_SET_SCALE_EVENT));
    fireEvent.click(screen.getByRole("button", { name: /^Calibrate instead/ }));
    // 250 px to 750 px of a 1000 px-wide 36" sheet: 18 paper inches.
    click(svg, 250, 250);
    fireEvent.pointerMove(svg, { pointerId: 1, clientX: 750, clientY: 250 });
    expect(document.querySelector('[data-measure-label="draft"]')?.textContent).toBe("18 in (no scale)");
    click(svg, 750, 250);
    expect(screen.getByRole("dialog", { name: "Set page scale" })).toBeTruthy();
    // The line stays in view while its length is asked.
    expect(document.querySelector("[data-calibration-line]")).not.toBeNull();
    expect(createAnnotationAction).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^Real length of the line/), { target: { value: `36'` } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const stroke = createAnnotationAction.mock.calls[0]![0].stroke;
    expect(stroke.shape).toEqual({ kind: "line" });
    expect(stroke.measure.kind).toBe("length");
    expect(stroke.measure.scale.unit).toBe("ft");
    // 18 paper inches = 36 ft, so 1 ft = 36 pt.
    expect(stroke.measure.scale.ptPerUnit).toBeCloseTo(36, 9);
    expect(screen.queryByRole("dialog", { name: "Set page scale" })).toBeNull();
  });

  it("says what to do while calibrating, from any measure tool, until the line is drawn (#780)", async () => {
    const svg = await renderLayer("measure-area");
    fireEvent.click(screen.getByRole("button", { name: "Set scale" }));
    fireEvent.click(screen.getByRole("button", { name: /^Calibrate instead/ }));
    expect(screen.queryByRole("dialog", { name: "Set page scale" })).toBeNull();
    expect(screen.getByText("Trace a known distance to set the scale.")).toBeTruthy();

    // One mouse drag draws the line and brings the box back.
    const mouse = { pointerId: 3, pointerType: "mouse", isPrimary: true, button: 0 };
    fireEvent.pointerDown(svg, { ...mouse, clientX: 250, clientY: 250 });
    fireEvent.pointerMove(svg, { ...mouse, clientX: 500, clientY: 250 });
    fireEvent.pointerUp(svg, { ...mouse, clientX: 750, clientY: 250 });
    expect(screen.getByLabelText(/^Real length of the line/)).toBeTruthy();
    expect(screen.queryByText("Trace a known distance to set the scale.")).toBeNull();
    expect(createAnnotationAction).not.toHaveBeenCalled();
  });

  it("the x stops calibrating (#780)", async () => {
    await renderLayer("measure-length");
    fireEvent.click(screen.getByRole("button", { name: "Set scale" }));
    fireEvent.click(screen.getByRole("button", { name: /^Calibrate instead/ }));
    fireEvent.click(screen.getByRole("button", { name: "Stop calibrating" }));
    expect(screen.getByText("No scale set. Lengths read 1:1.")).toBeTruthy();
  });

  it("a finger dragged with Length measures in one stroke and saves it (KAL-959)", async () => {
    const svg = await renderLayer("measure-length", [savedMeasurement("m1")]);
    const touch = { pointerId: 5, pointerType: "touch", isPrimary: true, button: 0 };
    fireEvent.pointerDown(svg, { ...touch, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(svg, { ...touch, clientX: 300, clientY: 100 });
    fireEvent.pointerUp(svg, { ...touch, clientX: 500, clientY: 100 });
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const stroke = createAnnotationAction.mock.calls[0]![0].stroke;
    expect(stroke.measure).toEqual({ kind: "length", scale: quarter, dim: { leader: 15.31 } });
    expect(stroke.points).toHaveLength(2);
    expect(stroke.points[1].xPct).toBeCloseTo(0.5);
  });

  it("a finger tap with Length still waits for the second end", async () => {
    const svg = await renderLayer("measure-length", [savedMeasurement("m1")]);
    const touch = { pointerId: 6, pointerType: "touch", isPrimary: true, button: 0 };
    fireEvent.pointerDown(svg, { ...touch, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(svg, { ...touch, clientX: 102, clientY: 101 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(createAnnotationAction).not.toHaveBeenCalled();
    expect(document.querySelector("[data-path-draft]")).not.toBeNull();
  });

  it("uses the sheet's scale for later measurements and labels saved ones", async () => {
    const svg = await renderLayer("measure-area", [savedMeasurement("m1")]);
    // 0.2 of 36" is 7.2 paper inches = 28' 10" at 1/4" = 1'.
    expect(document.querySelector('[data-measure-label="m1"]')?.textContent).toBe(`28' 10"`);
    click(svg, 100, 100);
    click(svg, 400, 100);
    click(svg, 400, 400);
    click(svg, 101, 101);
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const stroke = createAnnotationAction.mock.calls[0]![0].stroke;
    expect(stroke.shape).toEqual({ kind: "polygon" });
    expect(stroke.measure).toEqual({ kind: "area", scale: quarter });
    expect(screen.queryByRole("dialog", { name: "Set page scale" })).toBeNull();
  });

  it("keeps an unfinished perimeter, previews its closing edge, and commits it at the first tick", async () => {
    const svg = await renderLayer("measure-perimeter");
    click(svg, 100, 100);
    click(svg, 400, 100);
    fireEvent.keyDown(window, { key: "Enter" });
    expect(svg.querySelectorAll("[data-path-corner]")).toHaveLength(2);
    click(svg, 400, 400);
    const draft = svg.querySelector('[data-path-draft="measure-perimeter"]');
    expect(draft?.querySelector("path")?.getAttribute("d")).toMatch(/ Z$/);
    expect(draft?.querySelectorAll("[data-path-finish]")).toHaveLength(2);
    fireEvent.pointerDown(draft!.querySelector('[data-path-finish="close"]')!, { pointerId: 1, button: 0 });
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const stroke = createAnnotationAction.mock.calls[0]![0].stroke;
    expect(stroke.measure).toEqual({ kind: "perimeter" });
    expect(stroke.points.at(-1)).toEqual(stroke.points[0]);
  });

  it("persists a scale chosen on a blank sheet without adding a visible mark", async () => {
    await renderLayer("measure-perimeter");
    fireEvent(window, new CustomEvent(MEASURE_SET_SCALE_EVENT));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    expect(createAnnotationAction.mock.calls[0]![0].stroke).toMatchObject({
      pageScale: { ...quarter, display: "ftin", precision: 4 }, opacity: 0, locked: true,
    });
  });

  it.each([
    { reached: true, saved: [0, 1, 2] },
    { reached: false, saved: [0] },
  ])("sets the scale on every page it can reach (other pages answer: $reached)", async ({ reached, saved }) => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      reached ? new Response(JSON.stringify({ annotationsByPage: {} })) : new Response("", { status: 503 }),
    ));
    createAnnotationAction.mockImplementation(async (input) => ({
      ok: true,
      annotation: {
        id: input.annotationId, walkthroughId: "walkthrough-1", floorId: "floor-1", pageIndex: input.pageIndex,
        kind: "pen", stroke: input.stroke, revision: 1, updatedAt: "2026-12-23T00:00:00.000Z",
      },
    }));
    // Several pages save in one go.
    mutateSavedAnnotationsAction.mockImplementation(async ({ mutationId, operations }) => ({
      ok: true,
      mutationId,
      annotations: operations.map(({ annotationId, stroke }: { annotationId: string; stroke: unknown }) => ({
        id: annotationId, revision: 1, updatedAt: "2026-12-23T00:00:00.000Z", deletedAt: null, stroke,
      })),
    }));
    const sent = () => [
      ...createAnnotationAction.mock.calls.map(([input]) => input),
      ...mutateSavedAnnotationsAction.mock.calls.flatMap(([input]) => input.operations),
    ];
    await renderLayer("measure-length", [], 3);
    fireEvent(window, new CustomEvent(MEASURE_SET_SCALE_EVENT));
    fireEvent.click(screen.getByRole("radio", { name: "All 3 pages" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(sent()).toHaveLength(saved.length));
    const inputs = sent();
    expect(inputs.map((input) => input.pageIndex)).toEqual(saved);
    expect(inputs.every((input) => input.stroke.pageScale.ptPerUnit === quarter.ptPerUnit)).toBe(true);
    const note = screen.queryByText(/The scale is set on this page only/);
    if (reached) expect(note).toBeNull();
    else expect(note).toBeTruthy();
  });

  it("a saved default stands in on a page with no scale", async () => {
    localStorage.setItem("survey.measure.defaultScale", JSON.stringify(quarter));
    try {
      await renderLayer("measure-length");
      await waitFor(() => expect(screen.queryByText("No scale set. Lengths read 1:1.")).toBeNull());
    } finally {
      localStorage.clear();
    }
  });

  it("Set scale asks again and re-stamps the sheet's measurements", async () => {
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: true,
      annotations: [{ id: "11111111-1111-4111-8111-111111111111", stroke: null, revision: 2, updatedAt: "2026-11-13T00:00:00.000Z" }],
    });
    const existing = savedMeasurement("11111111-1111-4111-8111-111111111111");
    await renderLayer("measure-length", [existing]);
    fireEvent(window, new CustomEvent(MEASURE_SET_SCALE_EVENT));
    expect(screen.queryByLabelText(/^Real length of the line/)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: scaleFromPreset("1/8")!.label }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    const operation = mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0];
    expect(operation.type).toBe("update");
    expect(operation.stroke.measure.scale).toEqual({ ...scaleFromPreset("1/8"), display: "ftin", precision: 4 });
    expect(createAnnotationAction).not.toHaveBeenCalled();
  });

  it("uses the middle click as the vertex for Measure Angle, renders 90.0°, and omits premature Finish after 2 clicks (#481)", async () => {
    createAnnotationAction.mockImplementation(async (input: { annotationId: string; stroke: unknown }) => ({
      ok: true,
      annotation: {
        id: input.annotationId,
        walkthroughId: "walkthrough-1",
        floorId: "floor-1",
        pageIndex: 0,
        kind: "pen",
        stroke: input.stroke,
        revision: 1,
        updatedAt: "2026-11-27T00:00:00.000Z",
      },
    }));

    const svg = await renderLayer("measure-angle");

    // Click 1: left (300, 450)
    click(svg, 300, 450);
    expect(svg.querySelectorAll("[data-path-corner]")).toHaveLength(1);
    expect(svg.querySelectorAll("[data-path-finish]")).toHaveLength(0);

    // Click 2: middle/vertex (450, 450) — must NOT show a premature Finish path button.
    click(svg, 450, 450);
    expect(svg.querySelectorAll("[data-path-corner]")).toHaveLength(2);
    expect(svg.querySelectorAll("[data-path-finish]")).toHaveLength(0);

    // Pressing Enter or accidentally double-tapping click 2 must keep the 2-corner draft alive.
    fireEvent.keyDown(window, { key: "Enter" });
    click(svg, 450, 450);
    expect(svg.querySelectorAll("[data-path-corner]")).toHaveLength(2);
    expect(createAnnotationAction).not.toHaveBeenCalled();

    // Hovering at the 3rd point (450, 370) previews 90.0° at the middle vertex, not 28.1°.
    fireEvent.pointerMove(svg, { pointerId: 1, clientX: 450, clientY: 370 });
    expect(svg.querySelector('[data-measure-label="draft"]')?.textContent).toBe("90.0°");

    // Click 3: up (450, 370) auto-finishes as an L polyline with middle vertex at (450, 450).
    click(svg, 450, 370);
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));

    const savedStroke = createAnnotationAction.mock.calls[0]![0].stroke;
    expect(savedStroke.shape).toEqual({ kind: "polyline" });
    expect(savedStroke.measure).toEqual({ kind: "angle" });
    expect(savedStroke.points).toEqual([
      { xPct: 0.3, yPct: 0.9 },
      { xPct: 0.45, yPct: 0.9 },
      { xPct: 0.45, yPct: 0.74 },
    ]);

    const savedPath = svg.querySelector<SVGPathElement>("[data-annotation-id]");
    expect(savedPath?.getAttribute("d")).toBe("M 300 450 L 450 450 L 450 370");

    const savedLabel = svg.querySelector<SVGTextElement>('[data-measure-label]:not([data-measure-label="draft"])');
    expect(savedLabel?.textContent).toBe("90.0°");
  });
});
