import { describe, expect, it, vi } from "vitest";
import {
  importedPdfAnnotationEditPageKey,
  loadAnnotationsByPage,
  loadAnnotationsForPage,
  loadImportedPdfAnnotationEditsByAssetPage,
  mapImportedPdfAnnotationEditsByAssetPage,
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
      "id, walkthrough_id, floor_id, page_index, kind, stroke, version, updated_at, created_at, owner_id",
    );
    expect(query.eq).toHaveBeenCalledWith("walkthrough_id", "walkthrough-1");
    expect(query.eq).toHaveBeenCalledWith("page_index", 2);
    expect(query.eq).toHaveBeenCalledWith("floor_id", "floor-1");
    expect(query.is).toHaveBeenCalledWith("deleted_at", null);
    expect(query.order).toHaveBeenCalledWith("created_at", { ascending: true });
  });

  it("reads every mark of a page that holds more than Supabase answers at once", async () => {
    const rows = Array.from({ length: 1_203 }, (_, i) => annotationRow({ id: `ann-${i}`, floor_id: "floor-1", page_index: 2 }));
    const { supabase, query } = mockSupabase({ rows });
    const page = { supabase, walkthroughId: "walkthrough-1", floorId: "floor-1", pageIndex: 2 };
    expect(await loadAnnotationsForPage(page)).toHaveLength(1_203);
    // Marks saved at the same moment keep one order, so none falls between two reads.
    expect(query.order).toHaveBeenCalledWith("id", { ascending: true });
    const byPage = await loadAnnotationsByPage({ supabase, walkthroughId: "walkthrough-1" });
    expect(Object.values(byPage).flat()).toHaveLength(1_203);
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

  it("logs and fails when the page query fails, never an empty page", async () => {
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
    ).rejects.toThrow("Could not read the annotations.");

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

  it("loads bounded imported edits grouped by exact asset and page", async () => {
    const rows = [importedEditRow({ style: { color: "#fa3500", fillColor: "none" } })];
    const { supabase, query } = mockSupabase({ rows });

    await expect(
      loadImportedPdfAnnotationEditsByAssetPage({
        supabase,
        walkthroughId: WALKTHROUGH,
      }),
    ).resolves.toEqual({
      [importedPdfAnnotationEditPageKey(ASSET, 2)]: [
        {
          walkthroughId: WALKTHROUGH,
          floorId: FLOOR,
          assetId: ASSET,
          sourceAssetId: SOURCE_ASSET,
          pageIndex: 2,
          sourceId: "ink-1",
          box: {
            leftPct: 0.1,
            topPct: 0.2,
            widthPct: 0.3,
            heightPct: 0.2,
          },
          rotationDeg: 0,
          hidden: false,
          style: { color: "#fa3500", fillColor: "none" },
          revision: 3,
          updatedAt: "2026-07-14T12:00:00.000Z",
        },
      ],
    });
    expect(query.select).toHaveBeenCalledWith(
      "walkthrough_id, floor_id, asset_id, source_asset_id, page_index, source_annotation_id, left_pct, top_pct, width_pct, height_pct, rotation_deg, hidden, style, copy_source_id, copy_origin, revision, updated_at",
    );
    expect(query.eq).toHaveBeenCalledWith("walkthrough_id", WALKTHROUGH);
    expect(query.range).toHaveBeenCalledWith(0, 999);
  });

  it("rejects the entire imported-edit snapshot on malformed or duplicate rows", () => {
    expect(
      mapImportedPdfAnnotationEditsByAssetPage(
        [
          importedEditRow(),
          importedEditRow({
            source_annotation_id: "bad",
            rotation_deg: Number.NaN,
          }),
        ],
        WALKTHROUGH,
      ),
    ).toEqual({});
    expect(
      mapImportedPdfAnnotationEditsByAssetPage(
        [importedEditRow(), importedEditRow()],
        WALKTHROUGH,
      ),
    ).toEqual({});
    expect(
      mapImportedPdfAnnotationEditsByAssetPage(
        [importedEditRow({ walkthrough_id: OTHER_WALKTHROUGH })],
        WALKTHROUGH,
      ),
    ).toEqual({});
    expect(
      mapImportedPdfAnnotationEditsByAssetPage(
        Array.from({ length: 10_001 }, () => importedEditRow()),
        WALKTHROUGH,
      ),
    ).toEqual({});
  });
});

const WALKTHROUGH = "11111111-1111-4111-8111-111111111111";
const OTHER_WALKTHROUGH = "22222222-2222-4222-8222-222222222222";
const FLOOR = "33333333-3333-4333-8333-333333333333";
const ASSET = "44444444-4444-4444-8444-444444444444";
const SOURCE_ASSET = "55555555-5555-4555-8555-555555555555";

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

function importedEditRow(overrides: Record<string, unknown> = {}) {
  return {
    walkthrough_id: WALKTHROUGH,
    floor_id: FLOOR,
    asset_id: ASSET,
    source_asset_id: SOURCE_ASSET,
    page_index: 2,
    source_annotation_id: "ink-1",
    left_pct: 0.1,
    top_pct: 0.2,
    width_pct: 0.3,
    height_pct: 0.2,
    rotation_deg: 0,
    hidden: false,
    revision: 3,
    updated_at: "2026-07-14T12:00:00.000Z",
    ...overrides,
  };
}

function mockSupabase({
  rows,
  error = null,
}: {
  rows: unknown[] | null;
  error?: unknown;
}) {
  // Supabase answers at most 1,000 rows, whatever is asked.
  let at: [number, number] = [0, 1_000];
  const result = () => ({ data: rows?.slice(...at).slice(0, 1_000) ?? null, error });
  const query: Record<string, unknown> & PromiseLike<ReturnType<typeof result>> = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    is: vi.fn(() => query),
    order: vi.fn(() => query),
    range: vi.fn((from: number, to: number) => {
      at = [from, to + 1];
      return query;
    }),
    then: (resolve, reject) => Promise.resolve(result()).then(resolve, reject),
  };
  const supabase = {
    from: vi.fn(() => query),
  };

  return { supabase, query };
}
