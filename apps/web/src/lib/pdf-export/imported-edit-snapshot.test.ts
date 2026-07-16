import { describe, expect, it, vi } from "vitest";
import { fetchConfirmedImportedPdfAnnotationEditSnapshot } from "./imported-edit-snapshot";
import { PDF_EXPORT_LIMITS } from "./limits";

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

function clientWith(data: unknown[], error: unknown = null) {
  const calls: Array<[string, unknown]> = [];
  const query = {
    eq(column: string, value: string) {
      calls.push([`eq:${column}`, value]);
      return this;
    },
    order(column: string) {
      calls.push([`order:${column}`, true]);
      return this;
    },
    limit(count: number) {
      calls.push(["limit", count]);
      return this;
    },
    abortSignal(signal: AbortSignal) {
      calls.push(["signal", signal]);
      return this;
    },
    then(resolve: (value: { data: unknown[]; error: unknown }) => unknown) {
      return Promise.resolve({ data, error }).then(resolve);
    },
  };
  return {
    calls,
    client: { from: vi.fn(() => ({ select: vi.fn(() => query) })) },
  };
}

describe("fetchConfirmedImportedPdfAnnotationEditSnapshot", () => {
  it("returns only the exact active asset/source scope in deterministic order", async () => {
    const { client, calls } = clientWith([row()]);

    const result = await fetchConfirmedImportedPdfAnnotationEditSnapshot({
      client,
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
        rotationDeg: 90,
        hidden: false,
        revision: 3,
        updatedAt: "2026-07-15T20:00:00.000Z",
      },
    ]);
    expect(calls).toEqual(
      expect.arrayContaining([
        ["eq:walkthrough_id", walkthroughId],
        ["eq:floor_id", floorId],
        ["eq:asset_id", assetId],
        ["eq:source_asset_id", sourceAssetId],
        ["order:page_index", true],
        ["order:source_annotation_id", true],
      ]),
    );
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
          client: clientWith(data).client,
          walkthroughId,
          floorId,
          assetId,
          sourceAssetId,
          signal: new AbortController().signal,
        }),
      ).rejects.toThrow();
    }
  });

  it("charges the full returned payload to a provided shared byte budget", async () => {
    const data = [row()];
    const consumeJson = vi.fn(() => {
      throw new Error("combined snapshot budget exceeded");
    });

    await expect(
      fetchConfirmedImportedPdfAnnotationEditSnapshot({
        client: clientWith(data).client,
        walkthroughId,
        floorId,
        assetId,
        sourceAssetId,
        signal: new AbortController().signal,
        byteBudget: { consumeJson },
      }),
    ).rejects.toThrow(/combined snapshot budget exceeded/i);
    expect(consumeJson).toHaveBeenCalledWith(data);
  });
});
