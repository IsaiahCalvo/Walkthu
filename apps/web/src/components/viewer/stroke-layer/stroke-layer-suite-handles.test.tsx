// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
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
function layer(annotations: AnnotationRecord[]) {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
      <div data-testid="viewer-viewport">
        <div data-page-key="floor-1:0" data-page-width-pt={1000} data-page-height-pt={500} />
        <StrokeLayer
          walkthroughId="walkthrough-1"
          floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
          pageCount={{ "floor-1": 1 }}
          activeTool="select"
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

  it("frames a pen stroke on its ink, 2 page points clear", async () => {
    await pick([penMark(A)], A);
    const rect = frameRect();
    expect(rect.getAttribute("stroke")).toBe("#4a90e2");
    // Ink starts at x 100 less half the 4px width; 2 points (2px here) more.
    expect(Number(rect.getAttribute("x"))).toBeCloseTo(96);
  });

  it("hides the frame and grabbers while the mark is held, and brings them back on release", async () => {
    await pick([penMark(A)], A);
    fireEvent.pointerDown(hitOf(A), { pointerId: 2, button: 0, clientX: 150, clientY: 80 });
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")!.getAttribute("opacity")).toBe("0"));
    expect(handle("tl")!.style.opacity).toBe("0");
    expect(handle("rotate")!.style.opacity).toBe("0");
    fireEvent.pointerUp(hitOf(A), { pointerId: 2, clientX: 150, clientY: 80 });
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")!.getAttribute("opacity")).toBeNull());
    expect(handle("tl")!.style.opacity).toBe("");
  });

  it("puts one 0.6 frame round a group pick and no grabbers on its members", async () => {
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
    expect(handle("tl")).toBeNull();
    expect(handle("rotate")).toBeNull();
    expect(frameRect().getAttribute("stroke")).toBe("none");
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

  it("keeps today's chrome with the flag off", async () => {
    window.localStorage.setItem("walkthrough.flag.suite-match", "0");
    await pick([rectMark(A, 0.1, 0.1, 0.3, 0.3)], A);
    expect(frameRect().getAttribute("stroke")).toBe("#4a90e2");
    expect(handle("tl")!.style.borderWidth).toBe("1.5px");
    expect(handle("tl")!.hasAttribute("data-suite-handle")).toBe(false);
  });
});

function px(value: string) {
  return parseFloat(value);
}
