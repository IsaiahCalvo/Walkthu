// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord, FloorRecord } from "@/lib/walkthroughs";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { OPEN_COMMENTS_EVENT } from "../comments/comments-store";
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

describe("StrokeLayer annotation loading", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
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
    vi.unstubAllEnvs();
  });

  it("loads annotations only for pages inside the near-viewport window", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ annotations: [] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <div data-testid="viewer-viewport">
        <div data-page-key="floor-1:0" />
        <div data-page-key="floor-1:1" />
        <StrokeLayer
          walkthroughId="walkthrough-1"
          floors={floors}
          pageCount={{ "floor-1": 2 }}
          activeTool="select"
          annotationsByPage={{}}
        />
      </div>,
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("floorId=floor-1&pageIndex=0"),
      expect.objectContaining({ credentials: "same-origin" }),
    );
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining("pageIndex=1"),
      expect.anything(),
    );
  });

  it("renders saved-stroke transform handles only for the exact active viewer", async () => {
    const annotation = {
      id: "11111111-1111-4111-8111-111111111111",
      walkthrough_id: "walkthrough-1",
      floor_id: "floor-1",
      pageIndex: 0,
      kind: "pen" as const,
      stroke: {
        points: [
          { xPct: 0.2, yPct: 0.2 },
          { xPct: 0.8, yPct: 0.8 },
        ],
        color: "#000000",
        opacity: 1,
        widthPx: 2,
      },
      updated_at: "2026-07-14T00:00:00.000Z",
    };
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 100,
      bottom: 100,
      width: 100,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ annotations: [annotation] }), {
            status: 200,
          }),
      ),
    );

    const renderLayer = (activeWalkthroughId: string) => (
      <ViewerActiveStateProvider
        value={{ walkthroughId: activeWalkthroughId, isActive: true }}
      >
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={floors}
            pageCount={{ "floor-1": 1 }}
            activeTool="select"
            annotationsByPage={{ "floor-1:0": [annotation] }}
          />
        </div>
      </ViewerActiveStateProvider>
    );
    const { rerender } = render(renderLayer("walkthrough-2"));

    act(() => {
      dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
        walkthroughId: "walkthrough-1",
        annotationIds: [annotation.id],
      });
    });
    expect(
      document.querySelector('[data-selection-handle="rotate"]'),
    ).toBeNull();

    rerender(renderLayer("walkthrough-1"));
    act(() => {
      dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
        walkthroughId: "walkthrough-1",
        annotationIds: [annotation.id],
      });
    });

    await waitFor(() => {
      expect(
        document.querySelector('[data-selection-handle="rotate"]'),
      ).not.toBeNull();
    });
    // Four corners, four edge pills and the turn grabber, as in Survey.
    expect(document.querySelectorAll("[data-selection-handle]")).toHaveLength(
      9,
    );
  });

  it("opens the selected native mark's thread from the quick bar", async () => {
    vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "nightly");
    const mark = {
      id: "11111111-1111-4111-8111-111111111111",
      walkthrough_id: "walkthrough-1",
      floor_id: floors[0]!.id,
      pageIndex: 0,
      kind: "pen" as const,
      stroke: { points: [{ xPct: .2, yPct: .2 }, { xPct: .8, yPct: .8 }], color: "#000000", widthPx: 2, opacity: 1 },
      updated_at: "2026-11-19T00:00:00Z",
    };
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 800, 600));
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ annotations: [mark] })));
    const { findByRole } = render(
      <ViewerActiveStateProvider value={{ walkthroughId: mark.walkthrough_id, isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer walkthroughId={mark.walkthrough_id} floors={floors} pageCount={{ "floor-1": 1 }}
            activeTool="select" annotationsByPage={{ "floor-1:0": [mark] }} />
        </div>
      </ViewerActiveStateProvider>,
    );
    act(() => dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
      walkthroughId: mark.walkthrough_id, annotationIds: [mark.id],
    }));
    const bar = await findByRole("toolbar", { name: "Selection actions" });
    const open = vi.fn();
    window.addEventListener(OPEN_COMMENTS_EVENT, open, { once: true });
    fireEvent.click(within(bar).getByRole("button", { name: "Comment" }));
    expect(open).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      detail: { walkthroughId: mark.walkthrough_id, annotationId: mark.id, pageIndex: 0, floorId: mark.floor_id },
    }));
  });

  it("renders reloaded centerline segments and outline holes without bridges", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 100,
      bottom: 100,
      width: 100,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const base = {
      walkthrough_id: "walkthrough-1",
      floor_id: "floor-1",
      pageIndex: 0,
      kind: "pen" as const,
      updated_at: "2026-07-14T00:00:00.000Z",
    };
    const annotations = [
      {
        ...base,
        id: "centerline",
        stroke: {
          points: [
            { xPct: 0.1, yPct: 0.1 },
            { xPct: 0.2, yPct: 0.2 },
          ],
          geometry: {
            type: "centerline",
            segments: [
              [
                { xPct: 0.1, yPct: 0.1 },
                { xPct: 0.2, yPct: 0.2 },
              ],
              [
                { xPct: 0.8, yPct: 0.8 },
                { xPct: 0.9, yPct: 0.9 },
              ],
            ],
          },
          color: "#000000",
          opacity: 1,
          widthPx: 2,
        },
      },
      {
        ...base,
        id: "outline",
        stroke: {
          points: [
            { xPct: 0.1, yPct: 0.1 },
            { xPct: 0.9, yPct: 0.1 },
            { xPct: 0.9, yPct: 0.9 },
          ],
          geometry: {
            type: "outline",
            polygons: [
              [
                [
                  { xPct: 0.1, yPct: 0.1 },
                  { xPct: 0.9, yPct: 0.1 },
                  { xPct: 0.9, yPct: 0.9 },
                ],
                [
                  { xPct: 0.4, yPct: 0.4 },
                  { xPct: 0.6, yPct: 0.4 },
                  { xPct: 0.5, yPct: 0.6 },
                ],
              ],
            ],
          },
          color: "#ff0000",
          opacity: 0.5,
          widthPx: 4,
        },
      },
    ] as unknown as AnnotationRecord[];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ annotations }), { status: 200 }),
      ),
    );

    render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walkthrough-1", isActive: true }}
      >
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={floors}
            pageCount={{ "floor-1": 1 }}
            activeTool="pan"
            annotationsByPage={{ "floor-1:0": annotations }}
          />
        </div>
      </ViewerActiveStateProvider>,
    );

    await waitFor(() => {
      expect(
        document.querySelector('[data-annotation-id="centerline"]'),
      ).not.toBeNull();
    });
    const centerline = document.querySelector(
      '[data-annotation-id="centerline"]',
    );
    const outline = document.querySelector('[data-annotation-id="outline"]');
    expect(centerline?.getAttribute("d")?.match(/M /g)).toHaveLength(2);
    expect(outline?.getAttribute("d")?.match(/M /g)).toHaveLength(2);
    expect(outline?.getAttribute("fill-rule")).toBe("evenodd");
    expect(outline?.getAttribute("stroke")).toBe("none");
  });

  it("keeps page marks visible and Text tool interactive when resizing to phone width (#487)", async () => {
    const callbacks: Array<{ cb: IntersectionObserverCallback; target: Element; observer: IntersectionObserver }> = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private readonly cb: IntersectionObserverCallback) {}
        observe(target: Element) {
          callbacks.push({ cb: this.cb, target, observer: this as unknown as IntersectionObserver });
          this.cb(
            [{ isIntersecting: true, target } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
        }
        disconnect() {}
      },
    );
    const mark: AnnotationRecord = {
      id: "48700000-0000-4000-8000-000000000001",
      walkthrough_id: "walkthrough-1",
      floor_id: "floor-1",
      pageIndex: 0,
      kind: "pen",
      stroke: {
        points: [
          { xPct: 0.2, yPct: 0.2 },
          { xPct: 0.7, yPct: 0.7 },
        ],
        color: "#000000",
        opacity: 1,
        widthPx: 2,
      },
      updated_at: "2026-11-28T00:00:00.000Z",
    };
    let viewportWidth = 1280;
    let viewportHeight = 800;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") {
        return new DOMRect(0, 0, viewportWidth, viewportHeight);
      }
      return new DOMRect(10, 60, Math.min(viewportWidth - 20, 360), 500);
    });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ annotations: [mark] })));

    const renderView = (pageWrapperKey: string) => (
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div key={pageWrapperKey} data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={floors}
            pageCount={{ "floor-1": 1 }}
            activeTool="text"
            annotationsByPage={{ "floor-1:0": [mark] }}
          />
        </div>
      </ViewerActiveStateProvider>
    );

    const { rerender } = render(renderView("desktop-page"));

    await waitFor(() => {
      expect(document.querySelector(`[data-annotation-id="${mark.id}"]`)).not.toBeNull();
    });

    // Shrink to phone width and simulate Chromium's stale overflow:clip IntersectionObserver firing false.
    viewportWidth = 390;
    viewportHeight = 844;
    act(() => {
      for (const entry of callbacks) {
        entry.cb(
          [{ isIntersecting: false, target: entry.target } as IntersectionObserverEntry],
          entry.observer,
        );
      }
      window.dispatchEvent(new Event("resize"));
    });

    // Marks must stay visible and Text tool must still capture clicks.
    expect(document.querySelector(`[data-annotation-id="${mark.id}"]`)).not.toBeNull();
    const svg = document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]')!;
    expect(svg.style.pointerEvents).toBe("auto");
    fireEvent.pointerDown(svg, { pointerId: 1, button: 0, clientX: 120, clientY: 160 });
    fireEvent.pointerUp(svg, { pointerId: 1, button: 0, clientX: 120, clientY: 160 });
    expect(document.querySelector("textarea[data-text-draft]")).not.toBeNull();
    // GitHub #712: typing stops at the save limit instead of losing the box.
    expect(document.querySelector<HTMLTextAreaElement>("textarea[data-text-draft]")!.maxLength).toBe(4_000);

    // Replacing the [data-page-key] wrapper DOM node remounts the overlay cleanly.
    rerender(renderView("phone-page"));
    await waitFor(() => {
      expect(document.querySelector(`[data-annotation-id="${mark.id}"]`)).not.toBeNull();
    });
  });
});

class FakeResizeObserver {
  observe() {}
  disconnect() {}
}

class FakeIntersectionObserver {
  constructor(private readonly callback: IntersectionObserverCallback) {}

  observe(target: Element) {
    const pageKey = (target as HTMLElement).dataset.pageKey;
    this.callback(
      [
        {
          isIntersecting: pageKey === "floor-1:0",
          target,
        } as IntersectionObserverEntry,
      ],
      this as unknown as IntersectionObserver,
    );
  }

  disconnect() {}
}
