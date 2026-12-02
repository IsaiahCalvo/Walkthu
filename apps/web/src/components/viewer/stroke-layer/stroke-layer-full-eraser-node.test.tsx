// @vitest-environment jsdom

import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { StrokeLayer } from "./stroke-layer";
import { getStrokeStyleStore } from "./stroke-style-store";
import { ERASER_TAP_CLICK_WAIT_MS } from "./eraser-node-tap";

vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: vi.fn(),
  mutateSavedAnnotationsAction: vi.fn(),
}));

describe("Full Eraser over a Node (#583)", () => {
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
    getStrokeStyleStore().setEraserSettings({ mode: "entire" });
  });

  afterEach(() => {
    getStrokeStyleStore().setEraserSettings({ mode: "partial" });
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    // jsdom has no elementsFromPoint; the tests add their own.
    delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
  });

  async function renderEraserOverNode() {
    const nodeClick = vi.fn();
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0">
            <div data-pin-id="node-1" role="button" onClick={nodeClick}>
              <span data-testid="node-icon" />
            </div>
          </div>
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[
              { id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] },
            ]}
            pageCount={{ "floor-1": 1 }}
            activeTool="eraser"
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>,
    );
    const svg = await waitFor(() => {
      const element = document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]');
      expect(element).not.toBeNull();
      return element!;
    });
    const icon = document.querySelector('[data-testid="node-icon"]')!;
    Object.defineProperty(document, "elementsFromPoint", {
      configurable: true,
      value: vi.fn(() => [svg, icon]),
    });
    return { svg, nodeClick };
  }

  it("sends a tap that erased no mark to the Node under it, with the tap's click", async () => {
    const { svg, nodeClick } = await renderEraserOverNode();
    fireEvent.pointerDown(svg, { pointerId: 3, clientX: 200, clientY: 150 });
    fireEvent.pointerUp(svg, { pointerId: 3, clientX: 202, clientY: 151 });
    // Codex on PR 601: opened at pointer-up, the delete dialog took the
    // touch tap's own click on its buttons. The Node waits for that click.
    expect(nodeClick).not.toHaveBeenCalled();
    fireEvent.click(svg, { clientX: 202, clientY: 151 });
    expect(nodeClick).toHaveBeenCalledTimes(1);
    // The next click is the user's own again.
    fireEvent.click(svg, { clientX: 202, clientY: 151 });
    expect(nodeClick).toHaveBeenCalledTimes(1);
  });

  it("still opens the Node when the tap's click never comes", async () => {
    const { svg, nodeClick } = await renderEraserOverNode();
    vi.useFakeTimers();
    try {
      fireEvent.pointerDown(svg, { pointerId: 3, clientX: 200, clientY: 150 });
      fireEvent.pointerUp(svg, { pointerId: 3, clientX: 202, clientY: 151 });
      expect(nodeClick).not.toHaveBeenCalled();
      vi.advanceTimersByTime(ERASER_TAP_CLICK_WAIT_MS);
      expect(nodeClick).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves the Node alone when the eraser is swiped across it", async () => {
    const { svg, nodeClick } = await renderEraserOverNode();
    fireEvent.pointerDown(svg, { pointerId: 3, clientX: 100, clientY: 150 });
    fireEvent.pointerMove(svg, { pointerId: 3, clientX: 160, clientY: 150 });
    fireEvent.pointerUp(svg, { pointerId: 3, clientX: 220, clientY: 150 });
    expect(nodeClick).not.toHaveBeenCalled();
  });
});
