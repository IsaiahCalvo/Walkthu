// @vitest-environment jsdom

import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord, FloorRecord } from "@/lib/walkthroughs";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { ViewerModeProvider } from "../viewer-mode";
import { StrokeLayer } from "./stroke-layer";

const floors: FloorRecord[] = [
  {
    id: "floor-1",
    name: "Floor 1",
    level_index: 0,
    active_asset_id: null,
    floor_assets: [],
  },
];

const textBoxRing = [
  { xPct: 0.15, yPct: 0.2 },
  { xPct: 0.55, yPct: 0.2 },
  { xPct: 0.55, yPct: 0.35 },
  { xPct: 0.15, yPct: 0.35 },
  { xPct: 0.15, yPct: 0.2 },
];

const savedTextAnnotation: AnnotationRecord = {
  id: "11111111-1111-4111-8111-000000000574",
  walkthrough_id: "walkthrough-1",
  floor_id: "floor-1",
  pageIndex: 0,
  kind: "pen",
  stroke: {
    points: textBoxRing,
    geometry: {
      type: "centerline",
      segments: [textBoxRing],
    },
    color: "#d92d20",
    opacity: 1,
    widthPx: 2,
    text: {
      kind: "text",
      value: "Mount camera 9 ft above Door 4.2",
      fontSizePx: 18,
    },
  },
  revision: 1,
  updated_at: "2026-12-02T01:00:00.000Z",
};

class FakeResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    this.callback(
      [
        {
          target,
          contentRect: { width: 800, height: 600 } as DOMRectReadOnly,
        } as ResizeObserverEntry,
      ],
      this as unknown as ResizeObserver,
    );
  }
  unobserve() {}
  disconnect() {}
}

class FakeIntersectionObserver {
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.callback(
      [{ target, isIntersecting: true } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
  unobserve() {}
  disconnect() {}
}

describe("StrokeLayer public share readonly annotations (#574)", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      toJSON: () => ({}),
    });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 600 });
    if (!globalThis.CSS) {
      vi.stubGlobal("CSS", { escape: (value: string) => value });
    } else if (!CSS.escape) {
      Object.assign(CSS, { escape: (value: string) => value });
    }
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders saved text markups read-only without lazy fetching or allowing editing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <ViewerModeProvider value={{ mode: "readonly", shareCreatedAt: null, shareExpiresAt: null }}>
          <div data-testid="viewer-viewport">
            <div data-page-key="floor-1:0" style={{ width: 800, height: 600 }} />
            <StrokeLayer
              walkthroughId="walkthrough-1"
              floors={floors}
              pageCount={{ "floor-1": 1 }}
              activeTool="select"
              annotationsByPage={{ "floor-1:0": [savedTextAnnotation] }}
            />
          </div>
        </ViewerModeProvider>
      </ViewerActiveStateProvider>,
    );

    const pageEl = container.querySelector('[data-page-key="floor-1:0"]') as HTMLElement;
    Object.defineProperty(pageEl, "offsetWidth", { configurable: true, value: 800 });
    Object.defineProperty(pageEl, "offsetHeight", { configurable: true, value: 600 });
    Object.defineProperty(pageEl, "offsetLeft", { configurable: true, value: 0 });
    Object.defineProperty(pageEl, "offsetTop", { configurable: true, value: 0 });
    window.dispatchEvent(new Event("resize"));

    await waitFor(() => {
      const rendered = container.querySelector(`[data-annotation-id="${savedTextAnnotation.id}"]`);
      expect(rendered).not.toBeNull();
      expect(rendered?.textContent).toContain("Mount camera 9 ft above Door 4.2");
    });

    // No authenticated annotation fetch is attempted in readonly mode.
    expect(fetchMock).not.toHaveBeenCalled();

    // Clicking, double-clicking, and pressing Delete do not select, edit, or delete the mark.
    const mark = container.querySelector(`[data-annotation-id="${savedTextAnnotation.id}"]`)!;
    fireEvent.click(mark);
    fireEvent.doubleClick(mark);
    fireEvent.keyDown(window, { key: "Delete" });
    fireEvent.keyDown(window, { key: "Backspace" });

    expect(container.querySelector("textarea")).toBeNull();
    expect(container.querySelector(`[data-annotation-id="${savedTextAnnotation.id}"]`)).not.toBeNull();
  });
});
