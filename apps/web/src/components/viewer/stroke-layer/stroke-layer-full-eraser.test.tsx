// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { ViewerHistoryProvider } from "../viewer-history";
import { setMarksHidden } from "../marks-hidden";
import { StrokeLayer, type AnnotationRecord } from "./stroke-layer";
import { getStrokeStyleStore } from "./stroke-style-store";
import { requestAnnotationHistory } from "./undo-command-bus";

const mutate = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: vi.fn(),
  mutateSavedAnnotationsAction: (...args: unknown[]) => mutate(...args),
}));

const walk = "walkthrough-1";
const id = "11111111-1111-4111-8111-111111111111";
const p = (x: number, y: number) => ({ xPct: x / 1000, yPct: y / 500 });
const line: AnnotationRecord = {
  id, walkthrough_id: walk, floor_id: "floor-1", pageIndex: 0, kind: "pen",
  stroke: { points: [p(150, 200), p(850, 200)], color: "#ff0000", opacity: 1, widthPx: 2 },
  revision: 1, updated_at: "2026-11-23T00:00:00.000Z",
};
const ring = [p(200, 100), p(800, 100), p(800, 300), p(200, 300), p(200, 100)];
const note: AnnotationRecord = {
  ...line,
  stroke: {
    ...line.stroke, points: ring,
    geometry: { type: "centerline", segments: [ring, [p(50, 400), p(100, 200), p(200, 200)]] },
    text: { kind: "callout", value: "Door", fontSizePx: 22, format: { borderOpacity: 0 } },
  },
};

function layer(marks: AnnotationRecord[]) {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: walk, isActive: true }}>
      <ViewerHistoryProvider walkthroughId={walk}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId={walk}
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool="eraser"
            annotationsByPage={{ "floor-1:0": marks }}
          />
        </div>
      </ViewerHistoryProvider>
    </ViewerActiveStateProvider>
  );
}

const at = (clientX: number, clientY: number, pointerId = 3) => ({ pointerId, clientX, clientY, button: 0 });
const ink = () => document.querySelector(`[data-annotation-id="${id}"]`);
async function mount(marks = [line]) {
  const view = render(layer(marks));
  await waitFor(() => expect(ink()).not.toBeNull());
  const svg = document.querySelector('[data-stroke-layer-page="floor-1:0"]')!;
  return { svg, ...view };
}

describe("Eraser sweep and history", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("IntersectionObserver", class {
      constructor(private callback: IntersectionObserverCallback) {}
      observe(target: Element) {
        this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
      }
      disconnect() {}
    });
    vi.stubGlobal("CSS", { escape: (value: string) => value });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, right: 1000, bottom: 500, width: 1000, height: 500, x: 0, y: 0, toJSON: () => ({}),
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    getStrokeStyleStore().setEraserSettings({ mode: "entire", radiusPx: 10 });
    mutate.mockImplementation(async (input: { operations: Array<{ annotationId: string; expectedRevision: number }> }) => ({
      ok: true,
      annotations: input.operations.map(({ annotationId, expectedRevision }) => ({
        id: annotationId, revision: expectedRevision + 1, updatedAt: "2026-11-23T00:00:01.000Z",
      })),
    }));
  });

  afterEach(() => {
    cleanup();
    setMarksHidden(false);
    getStrokeStyleStore().setEraserSettings({ mode: "partial" });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("commits one crossing from down to up, and preserves redo after an empty swipe", async () => {
    const { svg } = await mount();
    fireEvent.pointerDown(svg, at(500, 150));
    fireEvent.pointerUp(svg, at(500, 250));
    await waitFor(() => expect(ink()).toBeNull());
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0]![0].operations).toEqual([expect.objectContaining({ type: "delete", annotationId: id })]);
    act(() => requestAnnotationHistory(walk, "undo"));
    await waitFor(() => expect(ink()).not.toBeNull());
    fireEvent.pointerDown(svg, at(500, 50));
    fireEvent.pointerUp(svg, at(900, 50));
    expect(mutate).toHaveBeenCalledTimes(2);
    act(() => requestAnnotationHistory(walk, "redo"));
    await waitFor(() => expect(ink()).toBeNull());
    expect(mutate.mock.calls.map(([input]) => input.operations[0].type)).toEqual(["delete", "restore", "delete"]);
  });

  it("uses the final segment in partial mode without deleting the whole line", async () => {
    getStrokeStyleStore().setEraserSettings({ mode: "partial" });
    const { svg } = await mount();
    fireEvent.pointerDown(svg, at(500, 150));
    fireEvent.pointerUp(svg, at(500, 250));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0]![0].operations[0]).toMatchObject({ type: "update", annotationId: id, stroke: { geometry: { type: "outline" } } });
  });

  it("leaves the page alone while a partial drag is held, and cuts on release", async () => {
    getStrokeStyleStore().setEraserSettings({ mode: "partial" });
    const { svg } = await mount();
    const before = ink()!.outerHTML;
    fireEvent.pointerDown(svg, at(500, 150));
    fireEvent.pointerMove(svg, at(500, 230));
    fireEvent.pointerMove(svg, at(500, 250));
    expect(document.querySelector("[data-eraser-trail]")).not.toBeNull();
    expect(ink()!.outerHTML).toBe(before);
    fireEvent.pointerUp(svg, at(500, 250));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
  });

  it("ignores a callout's blank side but catches its leader between move samples", async () => {
    const { svg } = await mount([note]);
    fireEvent.pointerDown(svg, at(710, 140));
    fireEvent.pointerMove(svg, at(820, 160));
    fireEvent.pointerUp(svg, at(850, 160));
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.pointerDown(svg, at(140, 140));
    fireEvent.pointerMove(svg, at(140, 260));
    fireEvent.pointerUp(svg, at(140, 280));
    await waitFor(() => expect(ink()).toBeNull());
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("drops a lost capture and only deletes visible unlocked ink on the next swipe", async () => {
    const { svg } = await mount([
      line,
      { ...line, id: "22222222-2222-4222-8222-222222222222", stroke: { ...line.stroke, locked: true } },
      { ...line, id: "33333333-3333-4333-8333-333333333333", stroke: { ...line.stroke, opacity: 0 } },
    ]);
    fireEvent.pointerDown(svg, at(500, 200));
    fireEvent.lostPointerCapture(svg, at(500, 200));
    fireEvent.pointerUp(svg, at(500, 200));
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.pointerDown(svg, at(500, 100, 4));
    fireEvent.pointerUp(svg, at(500, 300, 4));
    await waitFor(() => expect(ink()).toBeNull());
    expect(mutate.mock.calls[0]![0].operations).toEqual([expect.objectContaining({ type: "delete", annotationId: id })]);
  });

  it("rejects a second pointer, cancellation, hidden marks and a lock acquired mid-swipe", async () => {
    const target = { ...line, stroke: { ...line.stroke, locked: false } };
    const { svg } = await mount([target]);
    fireEvent.pointerDown(svg, at(500, 80));
    fireEvent.pointerUp(svg, at(500, 320, 4));
    fireEvent.pointerCancel(svg, at(500, 200));
    fireEvent.pointerUp(svg, at(500, 230));
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.pointerDown(svg, at(500, 200));
    act(() => setMarksHidden(true));
    fireEvent.pointerUp(svg, at(500, 230));
    act(() => setMarksHidden(false));
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.pointerDown(svg, at(500, 200));
    // Simulate a lock reaching the live record between preview and release.
    target.stroke.locked = true;
    fireEvent.pointerUp(svg, at(500, 230));
    expect(mutate).not.toHaveBeenCalled();
    expect(ink()).not.toBeNull();
  });
});
