import { describe, expect, it, vi } from "vitest";
import {
  loadAnnotationsForPage,
  parseAnnotationPageSearchParams,
} from "./details-annotations";
import type { RawAnnotation } from "./details-mappers";

describe("walkthrough detail annotations", () => {
  it("loads annotations through a walkthrough and page-scoped query", async () => {
    const rows = [
      annotationRow({ id: "ann-1", floor_id: "floor-1", page_index: 2 }),
    ];
    const { supabase, query } = mockSupabase({ rows });

    await expect(
      loadAnnotationsForPage({
        supabase,
        walkthroughId: "walkthrough-1",
        floorId: "floor-1",
        pageIndex: 2,
      }),
    ).resolves.toEqual([
      expect.objectContaining({
        id: "ann-1",
        floor_id: "floor-1",
        pageIndex: 2,
        revision: 1,
      }),
    ]);

    expect(query.select).toHaveBeenCalledWith(
      "id, walkthrough_id, floor_id, page_index, kind, stroke, version, updated_at",
    );
    expect(query.eq).toHaveBeenCalledWith("walkthrough_id", "walkthrough-1");
    expect(query.eq).toHaveBeenCalledWith("page_index", 2);
    expect(query.eq).toHaveBeenCalledWith("floor_id", "floor-1");
    expect(query.is).toHaveBeenCalledWith("deleted_at", null);
    expect(query.order).toHaveBeenCalledWith("created_at", { ascending: true });
  });

  it("supports the legacy all-floor page key without broadening the query", async () => {
    const rows = [annotationRow({ id: "ann-all", floor_id: null })];
    const { supabase, query } = mockSupabase({ rows });

    await expect(
      loadAnnotationsForPage({
        supabase,
        walkthroughId: "walkthrough-1",
        floorId: null,
        pageIndex: 0,
      }),
    ).resolves.toEqual([expect.objectContaining({ id: "ann-all" })]);

    expect(query.is).toHaveBeenCalledWith("floor_id", null);
    expect(query.eq).not.toHaveBeenCalledWith("floor_id", expect.anything());
  });

  it.each(["line", "arrow", "rect", "ellipse"] as const)(
    "preserves a persisted %s marker when the page reloads",
    async (kind) => {
      const row = annotationRow({
        stroke: {
          points: [
            { xPct: 0.1, yPct: 0.2 },
            { xPct: 0.8, yPct: 0.7 },
          ],
          geometry: {
            type: "centerline",
            segments: [[
              { xPct: 0.1, yPct: 0.2 },
              { xPct: 0.8, yPct: 0.7 },
            ]],
          },
          color: "#000000",
          opacity: 1,
          widthPx: 2,
          shape: { kind },
        },
      });
      const { supabase } = mockSupabase({ rows: [row] });
      const result = await loadAnnotationsForPage({
        supabase,
        walkthroughId: "walkthrough-1",
        floorId: "floor-1",
        pageIndex: 0,
      });
      expect(result[0]?.stroke.shape).toEqual({ kind });
    },
  );

  it("returns an empty list and logs when the page query fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase } = mockSupabase({
      rows: null,
      error: { code: "42501", message: "permission denied" },
    });

    await expect(
      loadAnnotationsForPage({
        supabase,
        walkthroughId: "walkthrough-1",
        floorId: "floor-1",
        pageIndex: 0,
      }),
    ).resolves.toEqual([]);

    expect(consoleError).toHaveBeenCalledWith(
      "[annotations:page]",
      expect.objectContaining({
        walkthroughId: "walkthrough-1",
        floorId: "floor-1",
        pageIndex: 0,
        code: "42501",
      }),
    );

    consoleError.mockRestore();
  });

  it("parses page-scoped route search params", () => {
    expect(
      parseAnnotationPageSearchParams(
        new URLSearchParams("floorId=floor-1&pageIndex=3"),
      ),
    ).toEqual({ ok: true, floorId: "floor-1", pageIndex: 3 });
    expect(
      parseAnnotationPageSearchParams(
        new URLSearchParams("floorId=all&pageIndex=0"),
      ),
    ).toEqual({ ok: true, floorId: null, pageIndex: 0 });
    expect(
      parseAnnotationPageSearchParams(
        new URLSearchParams("floorId=floor-1&pageIndex=-1"),
      ),
    ).toEqual({ ok: false, status: 400, error: "Invalid pageIndex" });
  });
});

function annotationRow(overrides: Partial<RawAnnotation> = {}): RawAnnotation {
  return {
    id: "ann-1",
    walkthrough_id: "walkthrough-1",
    floor_id: "floor-1",
    page_index: 0,
    kind: "pen",
    stroke: {
      points: [{ xPct: 0.1, yPct: 0.2 }],
      color: "#000000",
      opacity: 1,
      widthPx: 2,
    },
    version: 1,
    updated_at: "2026-05-29T12:00:00.000Z",
    ...overrides,
  };
}

function mockSupabase({
  rows,
  error = null,
}: {
  rows: RawAnnotation[] | null;
  error?: unknown;
}) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    is: vi.fn(() => query),
    order: vi.fn(async () => ({ data: rows, error })),
  };
  const supabase = {
    from: vi.fn(() => query),
  };

  return { supabase, query };
}
