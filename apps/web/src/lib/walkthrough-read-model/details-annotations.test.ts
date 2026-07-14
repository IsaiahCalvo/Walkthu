import { describe, expect, it, vi } from "vitest";
import {
  importedPdfAnnotationEditPageKey,
  loadAnnotationsForPage,
  loadImportedPdfAnnotationEditsByAssetPage,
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
      }),
    ]);

    expect(query.select).toHaveBeenCalledWith(
      "id, walkthrough_id, floor_id, page_index, kind, stroke, updated_at",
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

  it("loads validated imported PDF edits grouped by exact asset and page", async () => {
    const rows = [
      importedEditRow(),
      importedEditRow({
        source_annotation_id: "bad-rotation",
        rotation_deg: Number.NaN,
      }),
    ];
    const { supabase, query } = mockSupabase({ rows });

    await expect(
      loadImportedPdfAnnotationEditsByAssetPage({
        supabase,
        walkthroughId: "walkthrough-1",
      }),
    ).resolves.toEqual({
      [importedPdfAnnotationEditPageKey("asset-1", 2)]: [
        {
          assetId: "asset-1",
          sourceAssetId: "source-asset-1",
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
          revision: 3,
          updatedAt: "2026-07-14T12:00:00.000Z",
        },
      ],
    });

    expect(query.select).toHaveBeenCalledWith(
      "asset_id, source_asset_id, page_index, source_annotation_id, left_pct, top_pct, width_pct, height_pct, rotation_deg, hidden, revision, updated_at",
    );
    expect(query.eq).toHaveBeenCalledWith("walkthrough_id", "walkthrough-1");
    expect(query.order).toHaveBeenCalledWith("source_annotation_id", {
      ascending: true,
    });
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
    updated_at: "2026-05-29T12:00:00.000Z",
    ...overrides,
  };
}

function importedEditRow(overrides: Record<string, unknown> = {}) {
  return {
    asset_id: "asset-1",
    source_asset_id: "source-asset-1",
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
