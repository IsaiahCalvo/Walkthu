// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { registerAreaSelect } from "../selection/area-select-press";
import { setPagePins } from "../comments/page-pins-store";
import { StrokeLayer } from "./stroke-layer";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";

vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: vi.fn(),
  mutateSavedAnnotationsAction: vi.fn(async (input: { operations: Array<{ annotationId: string }> }) => ({
    ok: true,
    annotations: input.operations.map((operation) => ({
      id: operation.annotationId,
      revision: 2,
      updatedAt: "2026-11-29T00:00:01.000Z",
    })),
  })),
}));

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

function mark(id: string, points: Array<{ xPct: number; yPct: number }>, extra: Record<string, unknown> = {}): AnnotationRecord {
  return {
    id,
    walkthrough_id: "walkthrough-1",
    floor_id: "floor-1",
    pageIndex: 0,
    kind: "pen",
    stroke: { points, color: "#ff0000", opacity: 1, widthPx: 4, ...extra },
    revision: 1,
    updated_at: "2026-11-29T00:00:00.000Z",
  } as AnnotationRecord;
}

const ring = (left: number, top: number, right: number, bottom: number) => [
  { xPct: left, yPct: top },
  { xPct: right, yPct: top },
  { xPct: right, yPct: bottom },
  { xPct: left, yPct: bottom },
  { xPct: left, yPct: top },
];
const rectMark = (id: string, left: number, top: number, right: number, bottom: number) =>
  mark(id, ring(left, top, right, bottom), { shape: { kind: "rect" } });
const penMark = (id: string) =>
  mark(id, [
    { xPct: 0.1, yPct: 0.1 },
    { xPct: 0.2, yPct: 0.3 },
    { xPct: 0.3, yPct: 0.2 },
  ]);

// A 1000 x 500 page drawn at one point per px (see the mocked rect).
function layer(annotations: AnnotationRecord[], activeTool: "select" | "pan" = "select") {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
      <div data-testid="viewer-viewport">
        <div data-page-key="floor-1:0" data-page-width-pt={1000} data-page-height-pt={500} />
        <StrokeLayer
          walkthroughId="walkthrough-1"
          floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
          pageCount={{ "floor-1": 1 }}
          activeTool={activeTool}
          annotationsByPage={{ "floor-1:0": annotations }}
        />
      </div>
    </ViewerActiveStateProvider>
  );
}

const hitOf = (id: string) => document.querySelector(`[data-stroke-hit-segment^="${id}"]`)!;
const click = (target: Element, init: Record<string, unknown> = {}) => {
  fireEvent.pointerDown(target, { pointerId: 1, button: 0, clientX: 200, clientY: 100, ...init });
  fireEvent.pointerUp(target, { pointerId: 1, clientX: 200, clientY: 100, ...init });
};
const frameRect = () => document.querySelector("[data-stroke-selection] rect")!;
const handle = (id: string) => document.querySelector<HTMLButtonElement>(`[data-selection-handle="${id}"]`);

async function pick(annotations: AnnotationRecord[], id: string) {
  render(layer(annotations));
  // The flag hook reads a tick after mounting.
  await act(async () => {});
  await waitFor(() => expect(hitOf(id)).not.toBeNull());
  click(hitOf(id));
  await waitFor(() => expect(document.querySelector("[data-stroke-selection]")).not.toBeNull());
}

describe("StrokeLayer selection chrome (Nightly suite-match)", () => {
  beforeEach(() => {
    window.localStorage.setItem("walkthrough.flag.suite-match", "1");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
        }
        disconnect() {}
      },
    );
    vi.stubGlobal("CSS", { escape: (value: string) => value });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, right: 1_000, bottom: 500, width: 1_000, height: 500, x: 0, y: 0, toJSON: () => ({}),
    });
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("draws a rectangle border flush: no dashed frame, grabbers on its own edge", async () => {
    await pick([rectMark(A, 0.1, 0.1, 0.3, 0.3)], A);
    expect(frameRect().getAttribute("stroke")).toBe("none");
    const tl = handle("tl")!;
    // The rectangle's corner is at (100, 50): no half stroke width, no pad.
    expect(px(tl.style.left) + px(tl.style.width) / 2).toBeCloseTo(100);
    expect(px(tl.style.top) + px(tl.style.height) / 2).toBeCloseTo(50);
    expect(tl.style.width).toBe("12px");
    expect(tl.style.borderWidth).toBe("1px");
    expect(tl.hasAttribute("data-suite-handle")).toBe(true);
    expect(handle("rotate")!.style.width).toBe("21px");
  });

  it("adds a corner to the picked polygon with a double click on its side, and lets a click elsewhere go of it", async () => {
    await pick([mark(A, ring(0.1, 0.1, 0.3, 0.3), { shape: { kind: "polygon" } })], A);
    const corners = () => [...document.querySelectorAll<HTMLElement>("[data-poly-vertex]")];
    expect(corners()).toHaveLength(4);
    fireEvent.doubleClick(hitOf(A), { clientX: 180, clientY: 50 });
    await waitFor(() => expect(corners()).toHaveLength(5));
    const added = corners()[1]!;
    expect(px(added.style.left) + px(added.style.width) / 2).toBeCloseTo(180);
    expect(added.dataset.focused).toBe("true");
    fireEvent.pointerDown(document.body, { pointerId: 1, button: 0 });
    expect(document.querySelector("[data-focused]")).toBeNull();
    // Away from its sides a double click puts the box round it.
    fireEvent.doubleClick(hitOf(A), { clientX: 200, clientY: 100 });
    await waitFor(() => expect(handle("tl")).not.toBeNull());
    expect(corners()).toHaveLength(0);
  });

  it("wears Drawboard's pick look on the web too: blue wash, soft-edged grabbers, rotate below (KAL-968)", async () => {
    await pick([rectMark(A, 0.1, 0.1, 0.3, 0.3)], A);
    expect(frameRect().getAttribute("fill")).toBe("rgba(74, 144, 226, 0.16)");
    const tl = handle("tl")!;
    // Desk sizes stay Survey's: a 12px dot, a 21px rotate dot.
    expect(tl.style.width).toBe("12px");
    expect(tl.style.borderColor).toBe("rgba(0, 0, 0, 0.16)");
    const rotate = handle("rotate")!;
    expect(rotate.style.width).toBe("21px");
    expect(rotate.style.borderColor).toBe("rgba(0, 0, 0, 0.16)");
    // The rectangle runs y 50 to 150: the rotate grabber hangs below it.
    expect(px(rotate.style.top) + px(rotate.style.height) / 2).toBeGreaterThan(150);
  });

  it("wears Drawboard's phone look on a phone: blue wash, big white grabbers, rotate below (KAL-968)", async () => {
    Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: (query: string) => ({
      matches: query.includes("max-device-width: 599px"),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList });
    try {
      await pick([rectMark(A, 0.1, 0.1, 0.3, 0.3)], A);
      expect(frameRect().getAttribute("fill")).toBe("rgba(74, 144, 226, 0.16)");
      const tl = handle("tl")!;
      expect(tl.style.width).toBe("17px");
      expect(tl.style.borderColor).toBe("rgba(0, 0, 0, 0.16)");
      const rotate = handle("rotate")!;
      expect(rotate.style.width).toBe("25px");
      // Below the rectangle's bottom edge (y 150), not above its top (y 50).
      expect(px(rotate.style.top) + px(rotate.style.height) / 2).toBeGreaterThan(150);
    } finally {
      Reflect.deleteProperty(window, "matchMedia");
    }
  });

  it("frames a pen stroke on its ink, 2 page points clear", async () => {
    await pick([penMark(A)], A);
    const rect = frameRect();
    expect(rect.getAttribute("stroke")).toBe("#4a90e2");
    // Ink starts at x 100 less half the 4px width; 2 points (2px here) more.
    expect(Number(rect.getAttribute("x"))).toBeCloseTo(96);
    // Sized from the screen scale, not non-scaling-stroke, which ignores the
    // phone plan's CSS zoom and drew a faint dotted line (KAL-968).
    expect(rect.getAttribute("vector-effect")).toBeNull();
    expect(Number(rect.getAttribute("stroke-width"))).toBeCloseTo(2);
    expect(rect.getAttribute("stroke-dasharray")).toBe("4 4");
  });

  it("keeps chrome on a stationary press and hides it only during a drag", async () => {
    await pick([penMark(A)], A);
    fireEvent.pointerDown(hitOf(A), { pointerId: 2, button: 0, clientX: 150, clientY: 80 });
    const frame = () => document.querySelector("[data-stroke-selection]")!;
    expect(frame().getAttribute("opacity")).toBeNull();
    expect(handle("tl")!.style.opacity).toBe("");
    fireEvent.pointerMove(hitOf(A), { pointerId: 2, clientX: 152, clientY: 80 });
    expect(frame().getAttribute("opacity")).toBeNull();
    fireEvent.pointerMove(hitOf(A), { pointerId: 2, clientX: 157, clientY: 80 });
    expect(frame().getAttribute("opacity")).toBe("0");
    expect(handle("tl")!.style.opacity).toBe("0");
    expect(handle("rotate")!.style.opacity).toBe("0");
    fireEvent.pointerUp(hitOf(A), { pointerId: 2, clientX: 150, clientY: 80 });
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")!.getAttribute("opacity")).toBeNull());
    expect(handle("tl")!.style.opacity).toBe("");
  });

  it("shows the Pan cursor and glow without starting a mark drag", async () => {
    vi.stubGlobal("Path2D", class {});
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      isPointInPath: () => false,
      isPointInStroke: () => true,
    } as unknown as CanvasRenderingContext2D);
    render(layer([penMark(A)], "pan"));
    const svg = await waitFor(() => {
      const found = document.querySelector("[data-stroke-layer-page]");
      expect(found).not.toBeNull();
      return found!;
    });
    const page = svg.parentElement!;
    fireEvent.pointerMove(page, { pointerId: 1, pointerType: "mouse", clientX: 150, clientY: 80, buttons: 0 });
    expect(page.style.cursor).toBe("pointer");
    expect(svg.querySelector("[data-mark-hover-glow]")).not.toBeNull();
    expect(hitOf(A)).toBeNull();
    expect(fireEvent.pointerDown(page, { pointerId: 1, button: 0, clientX: 150, clientY: 80 })).toBe(true);
    fireEvent.pointerMove(page, { pointerId: 1, pointerType: "mouse", clientX: 210, clientY: 80, buttons: 1 });
    fireEvent.pointerUp(page, { pointerId: 1, button: 0, clientX: 210, clientY: 80 });
    expect(svg.querySelector("[data-mark-hover-glow]")).toBeNull();
    expect(svg.querySelector("[data-stroke-selection]")).toBeNull();
  });

  it("picks with a click under Pan, then drags and puts back that pick (KAL-987)", async () => {
    vi.stubGlobal("Path2D", class {});
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      isPointInPath: () => false,
      isPointInStroke: () => true,
    } as unknown as CanvasRenderingContext2D);
    const { mutateSavedAnnotationsAction } = await import("@/app/actions/annotation-actions");
    render(layer([penMark(A)], "pan"));
    const svg = await waitFor(() => {
      const found = document.querySelector("[data-stroke-layer-page]");
      expect(found).not.toBeNull();
      return found!;
    });
    click(svg.parentElement!, { clientX: 150, clientY: 80, pointerType: "mouse" });
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")).not.toBeNull());
    // Its parts tell the page not to pan under them.
    const held = hitOf(A);
    expect(held.closest('[data-pan-interactive="true"]')).not.toBeNull();
    expect(handle("tl")!.closest('[data-pan-interactive="true"]')).not.toBeNull();

    fireEvent.pointerDown(held, { pointerId: 2, button: 0, clientX: 150, clientY: 80 });
    fireEvent.pointerMove(svg, { pointerId: 2, clientX: 250, clientY: 80 });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(svg, { pointerId: 2, clientX: 250, clientY: 80 });
    expect(mutateSavedAnnotationsAction).not.toHaveBeenCalled();
    expect(document.querySelector("[data-stroke-selection]")).not.toBeNull();

    fireEvent.pointerDown(hitOf(A), { pointerId: 3, button: 0, clientX: 150, clientY: 80 });
    fireEvent.pointerMove(svg, { pointerId: 3, clientX: 250, clientY: 80 });
    fireEvent.pointerUp(svg, { pointerId: 3, clientX: 250, clientY: 80 });
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
  });

  it("picks no mark with the press that puts a page comment on it (KAL-1018)", async () => {
    vi.stubGlobal("Path2D", class {});
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      isPointInPath: () => false,
      isPointInStroke: () => true,
    } as unknown as CanvasRenderingContext2D);
    render(layer([penMark(A)], "pan"));
    const svg = await waitFor(() => {
      const found = document.querySelector("[data-stroke-layer-page]");
      expect(found).not.toBeNull();
      return found!;
    });
    act(() => setPagePins({ armedFor: "walkthrough-1" }));
    click(svg.parentElement!, { clientX: 150, clientY: 80, pointerType: "touch" });
    expect(document.querySelector("[data-stroke-selection]")).toBeNull();
    act(() => setPagePins({ armedFor: null }));
    click(svg.parentElement!, { clientX: 150, clientY: 80, pointerType: "touch" });
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")).not.toBeNull());
  });

  it("hands a drag from a mark that was not picked to the selection box (KAL-987)", async () => {
    const { mutateSavedAnnotationsAction } = await import("@/app/actions/annotation-actions");
    render(layer([penMark(A)]));
    await waitFor(() => expect(hitOf(A)).not.toBeNull());
    const begin = vi.fn(() => true);
    const off = registerAreaSelect(document.body, { begin, cancel: vi.fn() });
    const svg = document.querySelector("[data-stroke-layer-page]")!;
    fireEvent.pointerDown(hitOf(A), { pointerId: 1, button: 0, clientX: 150, clientY: 80 });
    fireEvent.pointerMove(svg, { pointerId: 1, clientX: 250, clientY: 80 });
    fireEvent.pointerUp(svg, { pointerId: 1, clientX: 250, clientY: 80 });
    off();
    expect(begin).toHaveBeenCalledTimes(1);
    expect(mutateSavedAnnotationsAction).not.toHaveBeenCalled();
  });

  it("puts one 0.6 frame round a group pick, with Survey's group grabbers on it", async () => {
    await pick([rectMark(A, 0.1, 0.1, 0.2, 0.2), rectMark(B, 0.5, 0.5, 0.7, 0.7)], A);
    click(hitOf(B), { shiftKey: true });
    const group = await waitFor(() => {
      const found = document.querySelector("[data-stroke-group-selection] rect");
      expect(found).not.toBeNull();
      return found!;
    });
    expect(group.getAttribute("stroke-opacity")).toBe("0.6");
    // Union of (100,50)-(200,100) and (500,250)-(700,350), 2 points clear.
    expect(Number(group.getAttribute("x"))).toBeCloseTo(98);
    expect(Number(group.getAttribute("y"))).toBeCloseTo(48);
    expect(Number(group.getAttribute("width"))).toBeCloseTo(604);
    expect(Number(group.getAttribute("height"))).toBeCloseTo(304);
    // The grabbers sit on the group frame, not on any one member.
    const tl = handle("tl")!;
    expect(px(tl.style.left) + px(tl.style.width) / 2).toBeCloseTo(98);
    expect(px(tl.style.top) + px(tl.style.height) / 2).toBeCloseTo(48);
    expect(document.querySelectorAll('[data-selection-handle="tl"]')).toHaveLength(1);
    expect(handle("rotate")!.hasAttribute("data-group-selection-handle")).toBe(true);
    expect(frameRect().getAttribute("stroke")).toBe("none");
  });

  it("resizes a group pick from its corner: one save for every member", async () => {
    await pick([rectMark(A, 0.1, 0.1, 0.2, 0.2), rectMark(B, 0.5, 0.5, 0.7, 0.7)], A);
    click(hitOf(B), { shiftKey: true });
    await waitFor(() => expect(handle("br")).not.toBeNull());
    const { mutateSavedAnnotationsAction } = await import("@/app/actions/annotation-actions");
    vi.mocked(mutateSavedAnnotationsAction).mockClear();
    const br = handle("br")!;
    // Union (100,50)-(700,350); drag its corner back by half.
    fireEvent.pointerDown(br, { pointerId: 3, button: 0, clientX: 702, clientY: 352 });
    fireEvent.pointerMove(br, { pointerId: 3, clientX: 402, clientY: 202 });
    fireEvent.pointerUp(br, { pointerId: 3, clientX: 402, clientY: 202 });
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    const { operations } = vi.mocked(mutateSavedAnnotationsAction).mock.calls[0]![0] as {
      operations: Array<{ annotationId: string; stroke: { points: Array<{ xPct: number; yPct: number }> } }>;
    };
    const byId = new Map(operations.map((operation) => [operation.annotationId, operation.stroke.points]));
    expect(byId.size).toBe(2);
    // A: (100,50)-(200,100) -> (100,50)-(150,75); B: (500,250)-(700,350) -> (300,150)-(400,200).
    expect(byId.get(A)![2]).toEqual({ xPct: 0.15, yPct: 0.15 });
    expect(byId.get(B)![0]).toEqual({ xPct: 0.3, yPct: 0.3 });
    expect(byId.get(B)![2]).toEqual({ xPct: 0.4, yPct: 0.4 });
  });

  it("turns a group pick about its centre with the rotate grabber", async () => {
    await pick([rectMark(A, 0.4, 0.3, 0.5, 0.4), rectMark(B, 0.55, 0.5, 0.6, 0.6)], A);
    click(hitOf(B), { shiftKey: true });
    await waitFor(() => expect(handle("rotate")).not.toBeNull());
    const { mutateSavedAnnotationsAction } = await import("@/app/actions/annotation-actions");
    vi.mocked(mutateSavedAnnotationsAction).mockClear();
    const rotate = handle("rotate")!;
    // Union (400,150)-(600,300), centre (500,225): a quarter turn clockwise.
    const startY = px(rotate.style.top) + px(rotate.style.height) / 2;
    fireEvent.pointerDown(rotate, { pointerId: 4, button: 0, clientX: 500, clientY: startY });
    fireEvent.pointerMove(rotate, { pointerId: 4, clientX: 500 + (225 - startY), clientY: 225 });
    fireEvent.pointerUp(rotate, { pointerId: 4, clientX: 500 + (225 - startY), clientY: 225 });
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    const { operations } = vi.mocked(mutateSavedAnnotationsAction).mock.calls[0]![0] as {
      operations: Array<{ annotationId: string; stroke: { rotationDeg?: number; points: Array<{ xPct: number; yPct: number }> } }>;
    };
    expect(operations).toHaveLength(2);
    for (const operation of operations) expect(operation.stroke.rotationDeg).toBe(90);
    const a = operations.find((operation) => operation.annotationId === A)!;
    // (400,150) about (500,225) by 90 degrees -> (575,125).
    expect(a.stroke.points[0]!.xPct).toBeCloseTo(0.575);
    expect(a.stroke.points[0]!.yPct).toBeCloseTo(0.25);
  });

  it("keeps a group with a locked member move-only", async () => {
    await pick(
      [mark(A, ring(0.1, 0.1, 0.2, 0.2), { shape: { kind: "rect" }, locked: true }), rectMark(B, 0.5, 0.5, 0.7, 0.7)],
      A,
    );
    click(hitOf(B), { shiftKey: true });
    await waitFor(() => expect(document.querySelector("[data-stroke-group-selection] rect")).not.toBeNull());
    expect(handle("tl")).toBeNull();
    expect(handle("rotate")).toBeNull();
  });

  it("moves the pick from anywhere in its box while Cmd / Ctrl is held", async () => {
    await pick([rectMark(A, 0.1, 0.1, 0.3, 0.3)], A);
    expect(document.querySelector("[data-modifier-move-zone]")).toBeNull();
    fireEvent.keyDown(window, { key: "Control", ctrlKey: true });
    const zone = await waitFor(() => {
      const found = document.querySelector<HTMLElement>("[data-modifier-move-zone]");
      expect(found).not.toBeNull();
      return found!;
    });
    // The rectangle (100,50)-(300,150), 4 screen px clear.
    expect(px(zone.style.left)).toBeCloseTo(96);
    expect(px(zone.style.width)).toBeCloseTo(208);
    expect(zone.style.zIndex).toBe("65");
    const { mutateSavedAnnotationsAction } = await import("@/app/actions/annotation-actions");
    vi.mocked(mutateSavedAnnotationsAction).mockClear();
    fireEvent.pointerDown(zone, { pointerId: 5, button: 0, clientX: 200, clientY: 100, ctrlKey: true });
    // Let go of the key mid-drag (move, not copy): the zone keeps the drag.
    fireEvent.keyUp(window, { key: "Control", ctrlKey: false });
    fireEvent.pointerMove(zone, { pointerId: 5, clientX: 250, clientY: 100 });
    fireEvent.pointerUp(zone, { pointerId: 5, clientX: 250, clientY: 100 });
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    const { operations } = vi.mocked(mutateSavedAnnotationsAction).mock.calls[0]![0] as {
      operations: Array<{ annotationId: string; stroke: { points: Array<{ xPct: number; yPct: number }> } }>;
    };
    expect(operations[0]!.stroke.points[0]).toEqual({ xPct: 0.15, yPct: 0.1 });
    await waitFor(() => expect(document.querySelector("[data-modifier-move-zone]")).toBeNull());
  });

  it("frames a cloud on the hull of its crowns", async () => {
    await pick([mark(A, ring(0.1, 0.1, 0.3, 0.3), { shape: { kind: "rect" }, lineStyle: "cloud" })], A);
    const rect = frameRect();
    expect(rect.getAttribute("stroke")).toBe("#4a90e2");
    // The crowns bulge past the drawn box (100,50)-(300,150), and the frame
    // clears them by 1.5 stroke widths: well outside the old 2-point pad.
    expect(Number(rect.getAttribute("x"))).toBeLessThan(100 - 2 - 6);
    expect(Number(rect.getAttribute("y"))).toBeLessThan(50 - 2 - 6);
    const tl = handle("tl")!;
    expect(px(tl.style.left) + px(tl.style.width) / 2).toBeCloseTo(Number(rect.getAttribute("x")));
  });

  it("hides the resize grabbers but keeps rotate while Cmd / Ctrl is held", async () => {
    await pick([penMark(A)], A);
    expect(handle("tl")).not.toBeNull();
    fireEvent.keyDown(window, { key: "Control", ctrlKey: true });
    await waitFor(() => expect(handle("tl")).toBeNull());
    expect(handle("rotate")).not.toBeNull();
    fireEvent.keyUp(window, { key: "Control", ctrlKey: false });
    await waitFor(() => expect(handle("tl")).not.toBeNull());
  });

  it("adds no group grabbers or move zone with the flag off", async () => {
    window.localStorage.setItem("walkthrough.flag.suite-match", "0");
    await pick([rectMark(A, 0.1, 0.1, 0.2, 0.2), rectMark(B, 0.5, 0.5, 0.7, 0.7)], A);
    click(hitOf(B), { shiftKey: true });
    fireEvent.keyDown(window, { key: "Control", ctrlKey: true });
    await act(async () => {});
    expect(document.querySelector("[data-stroke-group-selection]")).toBeNull();
    expect(document.querySelector("[data-group-selection-handle]")).toBeNull();
    expect(document.querySelector("[data-modifier-move-zone]")).toBeNull();
  });

  it("uses Survey handle sizing with the flag off", async () => {
    window.localStorage.setItem("walkthrough.flag.suite-match", "0");
    await pick([rectMark(A, 0.1, 0.1, 0.3, 0.3)], A);
    expect(frameRect().getAttribute("stroke")).toBe("#4a90e2");
    expect(handle("tl")!.style.borderWidth).toBe("1px");
    expect(handle("tl")!.hasAttribute("data-suite-handle")).toBe(true);
  });
});

function px(value: string) {
  return parseFloat(value);
}
