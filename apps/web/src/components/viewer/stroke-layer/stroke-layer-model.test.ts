import { describe, expect, it } from "vitest";
import { OWN_AUTHOR } from "@/lib/walkthrough-read-model/types";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  HIGHLIGHTER_DEFAULT,
  annotationHydrationSummary,
  annotationIdsForAvailableEvent,
  enumerateStrokeLayerPages,
  mergeEffectiveAnnotations,
  mergeFetchedAnnotationsByPage,
  mergeLiveMarks,
  optimisticAnnotationRecord,
  pageAnnotationsApiUrl,
  pageKeyFor,
  savedAnnotationToRecord,
  strokePayloadForLiveStroke,
  withUndoneMarks,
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

  it("shows marks as they were before changes undone while they still save", () => {
    const plain = makeAnnotation().stroke;
    const red = { ...plain, color: "#ff0000" };
    const drawn = makeAnnotation({ id: "optimistic-new" });
    const moved = makeAnnotation({ id: "moved", stroke: red });
    const deleted = makeAnnotation({ id: "deleted" });
    const other = makeAnnotation({ id: "other" });
    const shown = withUndoneMarks({ "floor-a:0": [drawn, moved, other] }, [
      new Map([["moved", makeAnnotation({ id: "moved", stroke: { ...plain, color: "#00ff00" } })]]),
      new Map([["new", null], ["moved", makeAnnotation({ id: "moved" })], ["deleted", deleted]]),
    ]);
    expect(shown["floor-a:0"].map((mark) => [mark.id, mark.stroke.color]).sort()).toEqual([
      ["deleted", "#000000"], ["moved", "#000000"], ["other", "#000000"],
    ]);
    // Once saved under its own id it stays off the page too.
    expect(withUndoneMarks({ "floor-a:0": [makeAnnotation({ id: "new" })] }, [new Map([["new", null]])])["floor-a:0"]).toEqual([]);
  });

  it("puts marks over one another as the server does, so two people see the same one on top", () => {
    const mark = (id: string, createdAt: string) => makeAnnotation({ id, createdAt });
    const first = mark("first", "2026-12-29T11:37:11.5+00:00");
    const mine = mark("mine", "2026-12-29T11:37:12+00:00");
    const theirs = mark("theirs", "2026-12-29T11:37:12.000001+00:00");
    const waiting = mark("optimistic-a", "2026-12-29T11:00:00.000Z");
    const ids = (page: Record<string, AnnotationRecord[]>) => page["floor-a:0"]!.map(({ id }) => id);

    // Drawn here before the other person's mark came: theirs is the later one.
    const live = mergeLiveMarks({ "floor-a:0": [first] }, [theirs]);
    const added = new Map([[waiting.id, waiting], [mine.id, mine]]);
    expect(ids(mergeEffectiveAnnotations(live, added, new Set()))).toEqual(["first", "mine", "theirs", "optimistic-a"]);
    expect(ids(mergeLiveMarks({ "floor-a:0": [first, theirs] }, [mine]))).toEqual(["first", "mine", "theirs"]);

    // Saved in one go: they stay as they were put down.
    const pasted = new Map(["z", "a", "m"].map((id) => [id, mark(id, "2026-12-29T11:38:00+00:00")]));
    expect(ids(mergeEffectiveAnnotations(live, pasted, new Set()))).toEqual(["first", "theirs", "z", "a", "m"]);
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

  it("keeps the authoritative revision with an optimistic stroke update", () => {
    const saved = makeAnnotation({ id: "saved-1", revision: 5 });
    const stroke = {
      ...saved.stroke,
      points: [{ xPct: 0.4, yPct: 0.5 }],
    };
    expect(
      mergeEffectiveAnnotations(
        { "floor-a:0": [saved] },
        new Map(),
        new Set(),
        new Map([
          [
            saved.id,
            {
              stroke,
              revision: 6,
              updated_at: "2026-01-01T00:00:01.000Z",
            },
          ],
        ]),
      ),
    ).toEqual({
      "floor-a:0": [
        {
          ...saved,
          stroke,
          revision: 6,
          updated_at: "2026-01-01T00:00:01.000Z",
        },
      ],
    });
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
        "floor-a:1": [makeAnnotation({ id: "b" }), makeAnnotation({ id: "c" })],
      }),
    ).toEqual(["a", "b", "c"]);
  });

  it("summarizes hydrated annotations", () => {
    expect(
      annotationHydrationSummary({
        "floor-a:0": [makeAnnotation({ id: "a" }), makeAnnotation({ id: "b" })],
        "floor-a:1": [],
      }),
    ).toEqual({ totalStrokes: 2, pages: 2 });
  });

  it("rounds live stroke points and applies the matching style", () => {
    const liveStroke: LiveStroke = {
      pageKey: "floor-a:0",
      floorId: "floor-a",
      pageIndex: 0,
      kind: "highlighter",
      points: [{ xPct: 0.123456, yPct: 0.987654 }],
      pointerId: 42,
    };

    expect(strokePayloadForLiveStroke(liveStroke)).toEqual({
      points: [{ xPct: 0.1235, yPct: 0.9877 }],
      geometry: {
        type: "centerline",
        segments: [[{ xPct: 0.1235, yPct: 0.9877 }]],
      },
      color: HIGHLIGHTER_DEFAULT.color,
      opacity: HIGHLIGHTER_DEFAULT.opacity,
      widthPx: HIGHLIGHTER_DEFAULT.widthPx,
      lineStyle: "solid",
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
    };
    const payload = strokePayloadForLiveStroke(liveStroke);
    const drawnHere = { authorId: OWN_AUTHOR, createdAt: "2026-01-01T00:00:00.000Z" };

    expect(
      optimisticAnnotationRecord({
        id: "optimistic-1",
        walkthroughId: "walkthrough-1",
        stroke: liveStroke,
        payload,
        updatedAt: "2026-01-01T00:00:00.000Z",
      }),
    ).toEqual(makeAnnotation({ id: "optimistic-1", stroke: payload, ...drawnHere }));

    expect(
      savedAnnotationToRecord({
        id: "saved-1",
        walkthroughId: "walkthrough-1",
        floorId: "floor-a",
        pageIndex: 0,
        kind: "pen",
        stroke: payload,
        revision: 1,
        updatedAt: "2026-01-01T00:00:00.000Z",
      }),
    ).toEqual(makeAnnotation({ id: "saved-1", stroke: payload, revision: 1, ...drawnHere }));
  });

  it("keys null-floor annotations under all", () => {
    expect(pageKeyFor(null, 3)).toBe("all:3");
  });
});
