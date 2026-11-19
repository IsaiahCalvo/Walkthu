import { describe, expect, it, vi } from "vitest";
import { fetchConfirmedImportedPdfAnnotationEditSnapshot } from "./imported-edit-snapshot";
import { PDF_EXPORT_LIMITS } from "./limits";
import { createPdfExportSnapshotByteBudget } from "./snapshot-budget";

const walkthroughId = "00000000-0000-4000-8000-000000000010";
const floorId = "00000000-0000-4000-8000-000000000020";
const assetId = "00000000-0000-4000-8000-000000000030";
const sourceAssetId = "00000000-0000-4000-8000-000000000040";

function row(overrides: Record<string, unknown> = {}) {
  return {
    walkthrough_id: walkthroughId,
    floor_id: floorId,
    asset_id: assetId,
    source_asset_id: sourceAssetId,
    page_index: 2,
    source_annotation_id: "12R",
    left_pct: 0.1,
    top_pct: 0.2,
    width_pct: 0.3,
    height_pct: 0.4,
    rotation_deg: 90,
    hidden: false,
    revision: 3,
    updated_at: "2026-07-15T20:00:00.000Z",
    ...overrides,
  };
}

function transportWith(data: unknown[], status = 200) {
  return {
    supabaseUrl: "https://example.supabase.co",
    publishableKey: "publishable-key",
    accessToken: "access-token",
    fetchImpl: vi.fn(async () =>
      new Response(JSON.stringify(data), {
        status,
        headers: { "content-type": "application/json" },
      }),
    ),
  };
}

describe("fetchConfirmedImportedPdfAnnotationEditSnapshot", () => {
  it("streams the exact RLS REST query through the remaining shared bytes", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify([row()]), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const result = await fetchConfirmedImportedPdfAnnotationEditSnapshot({
      transport: {
        supabaseUrl: "https://example.supabase.co",
        publishableKey: "publishable-key",
        accessToken: "access-token",
        fetchImpl,
      },
      walkthroughId,
      floorId,
      assetId,
      sourceAssetId,
      signal: new AbortController().signal,
      byteBudget: createPdfExportSnapshotByteBudget(),
    });

    expect(result).toHaveLength(1);
    const requestedUrl = (
      fetchImpl.mock.calls as unknown as Array<[URL]>
    )[0]![0];
    expect(requestedUrl.searchParams.get("select")?.split(",")).toContain("style");
    expect(requestedUrl.pathname).toBe(
      "/rest/v1/imported_pdf_annotation_edits",
    );
    expect(requestedUrl.searchParams.get("asset_id")).toBe(`eq.${assetId}`);
    expect(requestedUrl.searchParams.get("source_asset_id")).toBe(
      `eq.${sourceAssetId}`,
    );
    expect(requestedUrl.searchParams.get("order")).toBe(
      "page_index.asc,source_annotation_id.asc",
    );
  });

  it("returns only the exact active asset/source scope in deterministic order", async () => {
    const result = await fetchConfirmedImportedPdfAnnotationEditSnapshot({
      transport: transportWith([row({style: {fillColor: "#f00", opacity: .4}})]),
      walkthroughId,
      floorId,
      assetId,
      sourceAssetId,
      signal: new AbortController().signal,
    });

    expect(result).toEqual([
      {
        walkthroughId,
        floorId,
        assetId,
        sourceAssetId,
        pageIndex: 2,
        sourceId: "12R",
        box: {
          leftPct: 0.1,
          topPct: 0.2,
          widthPct: 0.3,
          heightPct: 0.4,
        },
        style: { fillColor: "#f00", opacity: .4 },
        rotationDeg: 90,
        hidden: false,
        revision: 3,
        updatedAt: "2026-07-15T20:00:00.000Z",
      },
    ]);
  });

  it("fails closed on oversized, duplicate, mixed-scope, or malformed confirmed rows", async () => {
    const invalidSnapshots = [
      Array.from({ length: PDF_EXPORT_LIMITS.maxAnnotations + 1 }, (_, index) =>
        row({ source_annotation_id: `${index + 1}R` }),
      ),
      [row(), row()],
      [row({ asset_id: "00000000-0000-4000-8000-000000000099" })],
      [row({ source_annotation_id: "annot_p0_1" })],
    ];

    for (const data of invalidSnapshots) {
      await expect(
        fetchConfirmedImportedPdfAnnotationEditSnapshot({
          transport: transportWith(data),
          walkthroughId,
          floorId,
          assetId,
          sourceAssetId,
          signal: new AbortController().signal,
        }),
      ).rejects.toThrow();
    }
  });
});
