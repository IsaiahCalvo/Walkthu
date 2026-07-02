// @vitest-environment jsdom

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord, FloorRecord } from "@/lib/walkthroughs";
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

  it("loads annotations only for pages inside the near-viewport window", async () => {
    const fetchMock = vi.fn(async () =>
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

  it("renders outline strokes as filled polygons and plain strokes as ink", async () => {
    const outlineStroke: AnnotationRecord = {
      id: "outlined",
      walkthrough_id: "walkthrough-1",
      floor_id: "floor-1",
      pageIndex: 0,
      kind: "pen",
      stroke: {
        points: [
          { xPct: 0.1, yPct: 0.1 },
          { xPct: 0.3, yPct: 0.1 },
          { xPct: 0.3, yPct: 0.2 },
        ],
        color: "#ef4444",
        opacity: 1,
        widthPx: 4,
        outline: {
          rings: [
            [
              { xPct: 0.1, yPct: 0.1 },
              { xPct: 0.3, yPct: 0.1 },
              { xPct: 0.3, yPct: 0.2 },
            ],
          ],
        },
      } as AnnotationRecord["stroke"],
      updated_at: "2026-07-01T00:00:00.000Z",
    };
    const plainStroke: AnnotationRecord = {
      ...outlineStroke,
      id: "plain",
      stroke: {
        points: [
          { xPct: 0.5, yPct: 0.5 },
          { xPct: 0.7, yPct: 0.6 },
        ],
        color: "#000000",
        opacity: 1,
        widthPx: 2,
      },
    };

    const { container } = render(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={floors}
            pageCount={{ "floor-1": 1 }}
            activeTool="select"
            annotationsByPage={{ "floor-1:0": [outlineStroke, plainStroke] }}
          />
        </div>
      </ViewerModeProvider>,
    );

    await waitFor(() => {
      expect(
        container.querySelector('[data-annotation-id="outlined"]'),
      ).not.toBeNull();
    });
    const outlined = container.querySelector('[data-annotation-id="outlined"]')!;
    expect(outlined.getAttribute("fill")).toBe("#ef4444");
    expect(outlined.getAttribute("fill-rule")).toBe("evenodd");
    expect(outlined.getAttribute("stroke")).toBe("none");

    const plain = container.querySelector('[data-annotation-id="plain"]')!;
    expect(plain.getAttribute("fill")).toBe("none");
    expect(plain.getAttribute("stroke")).toBe("#000000");
  });

  it("keeps the eraser inert in readonly share mode", async () => {
    const readonly = render(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={floors}
            pageCount={{ "floor-1": 1 }}
            activeTool="eraser"
            annotationsByPage={{}}
          />
        </div>
      </ViewerModeProvider>,
    );
    await waitFor(() => {
      expect(
        readonly.container.querySelector("[data-stroke-layer-page]"),
      ).not.toBeNull();
    });
    // Readonly downgrades the eraser to select: no hidden-cursor eraser UX.
    const readonlySvg = readonly.container.querySelector<SVGSVGElement>(
      "[data-stroke-layer-page]",
    )!;
    expect(readonlySvg.style.cursor).toBe("default");
    readonly.unmount();

    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ annotations: [] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const editable = render(
      <div data-testid="viewer-viewport">
        <div data-page-key="floor-1:0" />
        <StrokeLayer
          walkthroughId="walkthrough-1"
          floors={floors}
          pageCount={{ "floor-1": 1 }}
          activeTool="eraser"
          annotationsByPage={{}}
        />
      </div>,
    );
    await waitFor(() => {
      expect(
        editable.container.querySelector("[data-stroke-layer-page]"),
      ).not.toBeNull();
    });
    const editableSvg = editable.container.querySelector<SVGSVGElement>(
      "[data-stroke-layer-page]",
    )!;
    // Edit mode: the SVG radius circle replaces the native cursor.
    expect(editableSvg.style.cursor).toBe("none");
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
