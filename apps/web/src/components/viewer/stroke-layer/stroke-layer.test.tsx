// @vitest-environment jsdom

import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord, FloorRecord } from "@/lib/walkthroughs";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import {publishPageHistory,registerPageHistory} from "../page-history-bridge";
import {requestAnnotationHistory} from "./undo-command-bus";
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
  });

  it("routes saved page changes through the canvas undo and redo controls",async()=>{
    const replay=vi.fn(async()=>true),unregister=registerPageHistory("walkthrough-1",replay);
    try {
      render(<ViewerActiveStateProvider value={{walkthroughId:"walkthrough-1",isActive:true}}><StrokeLayer walkthroughId="walkthrough-1" floors={[]} pageCount={{}} activeTool="select" annotationsByPage={{}}/></ViewerActiveStateProvider>);
      const first={floorId:"f",assetId:"a",pageIndex:0},second={...first,pageIndex:1};
      act(()=>publishPageHistory({walkthroughId:"walkthrough-1",before:[first,second],after:[second,first]}));
      act(()=>requestAnnotationHistory("walkthrough-1","undo"));
      await waitFor(()=>expect(replay).toHaveBeenLastCalledWith([first,second],[second,first],undefined,"undo"));
      act(()=>requestAnnotationHistory("walkthrough-1","redo"));
      await waitFor(()=>expect(replay).toHaveBeenLastCalledWith([second,first],[first,second],undefined,"redo"));
      expect(replay).toHaveBeenCalledTimes(2);
    } finally {unregister();}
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
    expect(document.querySelectorAll("[data-selection-handle]")).toHaveLength(
      9,
    );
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
