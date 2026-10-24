// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { ViewerViewOptions } from "../viewer-view-options";
import { writeAnnotationSnapping } from "../survey/view-options/utils/annotationPreferences";
import { StrokeLayer } from "./stroke-layer";
const createAnnotationAction = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: (...args: unknown[]) => createAnnotationAction(...args),
  mutateSavedAnnotationsAction: vi.fn(),
}));

describe("snapping footer through real drawing gestures", () => {
  beforeEach(() => {
    writeAnnotationSnapping(true);
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("IntersectionObserver", class {
      constructor(private callback: IntersectionObserverCallback) {}
      observe(target: Element) { this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
      disconnect() {}
    });
    vi.stubGlobal("CSS", { escape: (value: string) => value });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, right: 1000, bottom: 500, width: 1000, height: 500, x: 0, y: 0, toJSON: () => ({}) });
    createAnnotationAction.mockResolvedValue({ ok: false, error: "test action captured" });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

  it.each([{ enabled: true, alt: false, shift: false, x: .8, y: .2 }, { enabled: false, alt: false, shift: false, x: .795, y: .21 }, { enabled: true, alt: true, shift: false, x: .795, y: .21 }, { enabled: true, alt: false, shift: true, x: .8, y: .2 }])("stores the drawn endpoint with snapping $enabled and Alt $alt", async ({ enabled, alt, shift, x, y }) => {
    const points = [{ xPct: .6, yPct: .2 }, { xPct: .8, yPct: .2 }];
    render(<ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
      <ViewerViewOptions />
      <div data-testid="viewer-viewport"><div data-page-key="floor-1:0" />
        <StrokeLayer walkthroughId="walkthrough-1" floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]} pageCount={{ "floor-1": 1 }} activeTool="shape-line" annotationsByPage={{ "floor-1:0": [{ id: "11111111-1111-4111-8111-111111111111", walkthrough_id: "walkthrough-1", floor_id: "floor-1", pageIndex: 0, kind: "pen", revision: 1, updated_at: "2026-10-24T00:00:00Z", stroke: { points, geometry: { type: "centerline", segments: [points] }, color: "#000000", opacity: 1, widthPx: 2, shape: { kind: "line" } } }] }} />
      </div>
    </ViewerActiveStateProvider>);
    if (!enabled) fireEvent.click(screen.getByRole("button", { name: "Snapping" }));
    const svg = await waitFor(() => { const node = document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'); expect(node).not.toBeNull(); return node!; });
    fireEvent.pointerDown(svg, { pointerId: 4, clientX: 100, clientY: 300, altKey: alt, shiftKey: shift });
    fireEvent.pointerMove(svg, { pointerId: 4, clientX: 795, clientY: 105, altKey: alt, shiftKey: shift });
    expect(!!document.querySelector("[data-snap-endpoint]")).toBe(enabled && !alt);
    fireEvent.pointerUp(svg, { pointerId: 4, clientX: 795, clientY: 105, altKey: alt, shiftKey: shift });
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledOnce());
    expect(createAnnotationAction.mock.calls[0]![0].stroke.points[1]).toEqual({ xPct: x, yPct: y });
    expect(document.querySelector("[data-snap-endpoint]")).toBeNull();
  });
});
