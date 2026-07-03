import { describe, expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  HIGHLIGHTER_DEFAULT,
  annotationHydrationSummary,
  annotationIdsForAvailableEvent,
  enumerateStrokeLayerPages,
  fragmentAnnotationRecord,
  fragmentStrokePayload,
  isDrawingTool,
  isShapeLayerTool,
  isStrokeLayerTool,
  liveStrokeForShapeTool,
  mergeEffectiveAnnotations,
  mergeFetchedAnnotationsByPage,
  optimisticAnnotationRecord,
  pageAnnotationsApiUrl,
  pageKeyFor,
  savedAnnotationToRecord,
  strokeOutlineRings,
  strokePayloadForLiveStroke,
  type LiveStroke,
} from "./stroke-layer-model";

function makeAnnotation(
  overrides: Partial<AnnotationRecord> = {},
): AnnotationRecord {
  return {
    id: "annotation-1",
    walkthrough_id: "walkthrough-1",
    floor_id: "floor-a",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [{ xPct: 0.1, yPct: 0.2 }],
      color: "#000000",
      opacity: 1,
      widthPx: 2,
    },
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("stroke layer model", () => {
  it("enumerates page keys for each floor and defaults missing counts to one", () => {
    expect(
      enumerateStrokeLayerPages(
        [{ id: "floor-a" }, { id: "floor-b" }, { id: "floor-c" }],
        { "floor-a": 2, "floor-c": 0 },
      ),
    ).toEqual([
      { floorId: "floor-a", pageIndex: 0, pageKey: "floor-a:0" },
      { floorId: "floor-a", pageIndex: 1, pageKey: "floor-a:1" },
      { floorId: "floor-b", pageIndex: 0, pageKey: "floor-b:0" },
    ]);
  });

  it("returns the server map by reference when there is no optimistic state", () => {
    const annotationsByPage = {
      "floor-a:0": [makeAnnotation()],
    };

    expect(
      mergeEffectiveAnnotations(annotationsByPage, new Map(), new Set()),
    ).toBe(annotationsByPage);
  });

  it("filters tombstones and appends optimistic annotations by page key", () => {
    const kept = makeAnnotation({ id: "kept" });
    const deleted = makeAnnotation({ id: "deleted" });
    const optimistic = makeAnnotation({
      id: "optimistic-1",
      pageIndex: 1,
    });
    const legacyOptimistic = makeAnnotation({
      id: "optimistic-legacy",
      floor_id: null,
      pageIndex: 2,
    });

    expect(
      mergeEffectiveAnnotations(
        { "floor-a:0": [kept, deleted] },
        new Map([
          [optimistic.id, optimistic],
          [legacyOptimistic.id, legacyOptimistic],
        ]),
        new Set([deleted.id]),
      ),
    ).toEqual({
      "floor-a:0": [kept],
      "floor-a:1": [optimistic],
      "all:2": [legacyOptimistic],
    });
  });

  it("dedupes an optimistic saved annotation when a lazy fetch returns it", () => {
    const saved = makeAnnotation({ id: "saved-1" });

    expect(
      mergeEffectiveAnnotations(
        { "floor-a:0": [saved] },
        new Map([[saved.id, saved]]),
        new Set(),
      ),
    ).toEqual({ "floor-a:0": [saved] });
  });

  it("replaces one fetched page without dropping other server pages", () => {
    const pageZero = makeAnnotation({ id: "page-0" });
    const pageOne = makeAnnotation({ id: "page-1", pageIndex: 1 });
    const nextPageOne = makeAnnotation({ id: "page-1-next", pageIndex: 1 });

    expect(
      mergeFetchedAnnotationsByPage(
        {
          "floor-a:0": [pageZero],
          "floor-a:1": [pageOne],
        },
        "floor-a:1",
        [nextPageOne],
      ),
    ).toEqual({
      "floor-a:0": [pageZero],
      "floor-a:1": [nextPageOne],
    });
  });

  it("builds the page-scoped annotation API URL", () => {
    expect(
      pageAnnotationsApiUrl({
        walkthroughId: "walk/1",
        floorId: "floor a",
        pageIndex: 2,
      }),
    ).toBe(
      "/api/walkthroughs/walk%2F1/annotations?floorId=floor+a&pageIndex=2",
    );
  });

  it("flattens available annotation ids in page insertion order", () => {
    expect(
      annotationIdsForAvailableEvent({
        "floor-a:0": [makeAnnotation({ id: "a" })],
        "floor-a:1": [
          makeAnnotation({ id: "b" }),
          makeAnnotation({ id: "c" }),
        ],
      }),
    ).toEqual(["a", "b", "c"]);
  });

  it("summarizes hydrated annotations", () => {
    expect(
      annotationHydrationSummary({
        "floor-a:0": [
          makeAnnotation({ id: "a" }),
          makeAnnotation({ id: "b" }),
        ],
        "floor-a:1": [],
      }),
    ).toEqual({ totalStrokes: 2, pages: 2 });
  });

  it("rounds live stroke points and applies the captured style with tool opacity", () => {
    const liveStroke: LiveStroke = {
      pageKey: "floor-a:0",
      floorId: "floor-a",
      pageIndex: 0,
      kind: "highlighter",
      points: [{ xPct: 0.123456, yPct: 0.987654 }],
      pointerId: 42,
      style: { color: "#86efac", widthPx: 20 },
    };

    expect(strokePayloadForLiveStroke(liveStroke)).toEqual({
      points: [{ xPct: 0.1235, yPct: 0.9877 }],
      color: "#86efac",
      opacity: HIGHLIGHTER_DEFAULT.opacity,
      widthPx: 20,
    });
  });

  it("falls back to the kind defaults when the captured style is unusable", () => {
    const liveStroke: LiveStroke = {
      pageKey: "floor-a:0",
      floorId: "floor-a",
      pageIndex: 0,
      kind: "highlighter",
      points: [{ xPct: 0.5, yPct: 0.5 }],
      pointerId: 42,
      style: { color: "", widthPx: Number.NaN },
    };

    expect(strokePayloadForLiveStroke(liveStroke)).toEqual({
      points: [{ xPct: 0.5, yPct: 0.5 }],
      color: HIGHLIGHTER_DEFAULT.color,
      opacity: HIGHLIGHTER_DEFAULT.opacity,
      widthPx: HIGHLIGHTER_DEFAULT.widthPx,
    });
  });

  it("maps optimistic and saved annotation records without changing field names", () => {
    const liveStroke: LiveStroke = {
      pageKey: "floor-a:0",
      floorId: "floor-a",
      pageIndex: 0,
      kind: "pen",
      points: [{ xPct: 0.1, yPct: 0.2 }],
      pointerId: 7,
      style: { color: "#000000", widthPx: 2 },
    };
    const payload = strokePayloadForLiveStroke(liveStroke);

    expect(
      optimisticAnnotationRecord({
        id: "optimistic-1",
        walkthroughId: "walkthrough-1",
        stroke: liveStroke,
        payload,
        updatedAt: "2026-01-01T00:00:00.000Z",
      }),
    ).toEqual(makeAnnotation({ id: "optimistic-1", stroke: payload }));

    expect(
      savedAnnotationToRecord({
        id: "saved-1",
        walkthroughId: "walkthrough-1",
        floorId: "floor-a",
        pageIndex: 0,
        kind: "pen",
        stroke: payload,
        updatedAt: "2026-01-01T00:00:00.000Z",
      }),
    ).toEqual(makeAnnotation({ id: "saved-1", stroke: payload }));
  });

  it("keys null-floor annotations under all", () => {
    expect(pageKeyFor(null, 3)).toBe("all:3");
  });

  it("reads outline rings only when they hold at least one usable ring", () => {
    const plain = makeAnnotation().stroke;
    expect(strokeOutlineRings(plain)).toBeNull();

    const ring = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.2, yPct: 0.1 },
      { xPct: 0.2, yPct: 0.2 },
    ];
    const degenerate = [{ xPct: 0.5, yPct: 0.5 }];
    const outlined = {
      ...plain,
      outline: { rings: [ring, degenerate] },
    } as AnnotationRecord["stroke"];
    expect(strokeOutlineRings(outlined)).toEqual([ring]);

    const onlyDegenerate = {
      ...plain,
      outline: { rings: [degenerate] },
    } as AnnotationRecord["stroke"];
    expect(strokeOutlineRings(onlyDegenerate)).toBeNull();
  });

  it("builds fragment payloads and records that inherit the source style and page", () => {
    const source = makeAnnotation({
      id: "source-1",
      stroke: {
        points: [{ xPct: 0.1, yPct: 0.2 }],
        color: "#ef4444",
        opacity: 0.4,
        widthPx: 12,
      },
    });
    const outer = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.1 },
      { xPct: 0.3, yPct: 0.3 },
    ];
    const payload = fragmentStrokePayload({
      source: source.stroke,
      points: outer,
      rings: [outer],
    });

    expect(payload).toEqual({
      points: outer,
      color: "#ef4444",
      opacity: 0.4,
      widthPx: 12,
      outline: { rings: [outer] },
    });

    expect(
      fragmentAnnotationRecord({
        id: "optimistic-frag-1",
        source,
        stroke: payload,
        updatedAt: "2026-07-01T00:00:00.000Z",
      }),
    ).toEqual({
      id: "optimistic-frag-1",
      walkthrough_id: source.walkthrough_id,
      floor_id: source.floor_id,
      pageIndex: source.pageIndex,
      kind: source.kind,
      stroke: payload,
      updated_at: "2026-07-01T00:00:00.000Z",
    });
  });
});

describe("shape tool wiring", () => {
  it("classifies shape tools as stroke-layer tools but not drawing tools", () => {
    expect(isShapeLayerTool("shape-rect")).toBe(true);
    expect(isShapeLayerTool("shape-arrow")).toBe(true);
    expect(isShapeLayerTool("pen")).toBe(false);
    expect(isDrawingTool("shape-rect")).toBe(false);
    // Shapes engage the same pointer capture as pen/eraser.
    expect(isStrokeLayerTool("shape-ellipse")).toBe(true);
    expect(isStrokeLayerTool("shape-line")).toBe(true);
    expect(isStrokeLayerTool("select")).toBe(false);
  });

  it("builds a shape live stroke persisting under kind='pen'", () => {
    const stroke = liveStrokeForShapeTool("shape-rect", {
      pageKey: "floor-a:0",
      floorId: "floor-a",
      pageIndex: 0,
      points: [{ xPct: 0.1, yPct: 0.1 }],
      pointerId: 3,
      style: { color: "#ef4444", widthPx: 4 },
    });
    expect(stroke).not.toBeNull();
    expect(stroke!.kind).toBe("pen");
    expect(stroke!.shape).toBe("rect");
  });

  it("returns null for non-shape tools", () => {
    expect(
      liveStrokeForShapeTool("pen", {
        pageKey: "floor-a:0",
        floorId: "floor-a",
        pageIndex: 0,
        points: [{ xPct: 0.1, yPct: 0.1 }],
        pointerId: 3,
        style: { color: "#000000", widthPx: 2 },
      }),
    ).toBeNull();
  });

  it("stamps the shape marker and opacity 1 into the persisted payload", () => {
    const liveStroke: LiveStroke = {
      pageKey: "floor-a:0",
      floorId: "floor-a",
      pageIndex: 0,
      kind: "pen",
      shape: "ellipse",
      points: [
        { xPct: 0.1, yPct: 0.2 },
        { xPct: 0.5, yPct: 0.2 },
        { xPct: 0.5, yPct: 0.6 },
        { xPct: 0.1, yPct: 0.6 },
      ],
      pointerId: 9,
      style: { color: "#3b82f6", widthPx: 4 },
    };

    expect(strokePayloadForLiveStroke(liveStroke)).toEqual({
      points: [
        { xPct: 0.1, yPct: 0.2 },
        { xPct: 0.5, yPct: 0.2 },
        { xPct: 0.5, yPct: 0.6 },
        { xPct: 0.1, yPct: 0.6 },
      ],
      color: "#3b82f6",
      opacity: 1,
      widthPx: 4,
      shape: { kind: "ellipse" },
    });
  });
});
