// @vitest-environment jsdom

import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { ViewerHistoryProvider } from "../viewer-history";
import { StrokeLayer } from "./stroke-layer";

const create = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: (...args: unknown[]) => create(...args),
  mutateSavedAnnotationsAction: vi.fn(),
}));

const walk = "walkthrough-1";
const at = (clientX: number, clientY: number) => ({ pointerId: 3, pointerType: "touch", isPrimary: true, clientX, clientY, button: 0 });

// A slow Android phone lifts the finger well past the last move it reported.
describe("a line ends where the finger lifts", () => {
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
    create.mockImplementation(async (input: object) => ({
      ok: true,
      annotation: { ...input, id: "11111111-1111-4111-8111-111111111111", revision: 1, updatedAt: "2026-12-29T00:00:00.000Z" },
    }));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it.each(["pen", "highlighter"] as const)("%s", async (activeTool) => {
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: walk, isActive: true }}>
        <ViewerHistoryProvider walkthroughId={walk}>
          <div data-testid="viewer-viewport">
            <div data-page-key="floor-1:0" />
            <StrokeLayer
              walkthroughId={walk}
              floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
              pageCount={{ "floor-1": 1 }}
              activeTool={activeTool}
              annotationsByPage={{ "floor-1:0": [] }}
            />
          </div>
        </ViewerHistoryProvider>
      </ViewerActiveStateProvider>,
    );
    await waitFor(() => expect(document.querySelector('[data-stroke-layer-page="floor-1:0"]')).not.toBeNull());
    const svg = document.querySelector('[data-stroke-layer-page="floor-1:0"]')!;
    fireEvent.pointerDown(svg, at(250, 200));
    fireEvent.pointerMove(svg, at(400, 200));
    fireEvent.pointerMove(svg, at(600, 200));
    fireEvent.pointerUp(svg, at(850, 200));
    await waitFor(() => expect(create).toHaveBeenCalled());
    const found: number[] = [];
    JSON.stringify(create.mock.calls[0], (key, value) => {
      if (key === "xPct") found.push(value);
      return value;
    });
    expect(Math.min(...found)).toBeCloseTo(0.25, 2);
    expect(Math.max(...found)).toBeCloseTo(0.85, 2);
  });
});
