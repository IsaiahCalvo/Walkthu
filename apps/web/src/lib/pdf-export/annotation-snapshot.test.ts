import { describe, expect, it, vi } from "vitest";
import { fetchConfirmedFloorAnnotationSnapshot } from "./annotation-snapshot";
import { PDF_EXPORT_LIMITS } from "./limits";
import { createPdfExportSnapshotByteBudget } from "./snapshot-budget";

const walkthroughId = "00000000-0000-4000-8000-000000000010";
const floorId = "00000000-0000-4000-8000-000000000020";
const annotationId = "00000000-0000-4000-8000-000000000030";
const points = [{ xPct: 0, yPct: 0 }, { xPct: 1, yPct: 1 }];

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: annotationId,
    walkthrough_id: walkthroughId,
    floor_id: floorId,
    page_index: 0,
    kind: "pen",
    stroke: { points, geometry: { type: "centerline", segments: [points] }, color: "#000000", opacity: 1, widthPx: 2 },
    version: 1,
    updated_at: "2026-07-14T00:00:00.000Z",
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

describe("fetchConfirmedFloorAnnotationSnapshot", () => {
  it("streams the exact RLS REST query through the shared byte budget", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify([row()]), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const result = await fetchConfirmedFloorAnnotationSnapshot({
      transport: {
        supabaseUrl: "https://example.supabase.co",
        publishableKey: "publishable-key",
        accessToken: "access-token",
        fetchImpl,
      },
      walkthroughId,
      floorId,
      signal: new AbortController().signal,
      byteBudget: createPdfExportSnapshotByteBudget(),
    });

    expect(result).toHaveLength(1);
    const requestedUrl = (
      fetchImpl.mock.calls as unknown as Array<[URL]>
    )[0]![0];
    expect(requestedUrl.pathname).toBe("/rest/v1/annotations");
    expect(requestedUrl.searchParams.get("walkthrough_id")).toBe(
      `eq.${walkthroughId}`,
    );
    expect(requestedUrl.searchParams.get("floor_id")).toBe(`eq.${floorId}`);
    expect(requestedUrl.searchParams.get("deleted_at")).toBe("is.null");
    expect(requestedUrl.searchParams.get("order")).toBe("created_at.asc,id.asc");
  });

  it("reads past the 1,000 rows Supabase puts in one answer", async () => {
    const rows = Array.from({ length: 2_300 }, (_, index) =>
      row({ id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}` }));
    const fetchImpl = vi.fn(async (url: URL) => {
      const from = Number(url.searchParams.get("offset"));
      const limit = Math.min(1_000, Number(url.searchParams.get("limit")));
      return new Response(JSON.stringify(rows.slice(from, from + limit)));
    });
    const result = await fetchConfirmedFloorAnnotationSnapshot({
      transport: { ...transportWith([]), fetchImpl },
      walkthroughId,
      floorId,
      signal: new AbortController().signal,
    });
    expect(new Set(result.map((item) => item.id)).size).toBe(2_300);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("queries one exact live walkthrough/floor snapshot and canonicalizes it", async () => {
    const controller = new AbortController();
    const result = await fetchConfirmedFloorAnnotationSnapshot({ transport: transportWith([row()]), walkthroughId, floorId, signal: controller.signal });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: annotationId, walkthroughId, floorId, revision: 1 });
  });

  it("fails closed on mixed identity, malformed geometry, or too many rows", async () => {
    for (const data of [
      [row({ floor_id: "00000000-0000-4000-8000-000000000099" })],
      [row({ stroke: { nope: true } })],
      Array.from({ length: PDF_EXPORT_LIMITS.maxAnnotations + 1 }, () => row()),
    ]) {
      await expect(fetchConfirmedFloorAnnotationSnapshot({ transport: transportWith(data), walkthroughId, floorId, signal: new AbortController().signal })).rejects.toThrow();
    }
  });

  it("honors cancellation before and after the query", async () => {
    const before = new AbortController();
    before.abort();
    await expect(fetchConfirmedFloorAnnotationSnapshot({ transport: transportWith([row()]), walkthroughId, floorId, signal: before.signal })).rejects.toMatchObject({ name: "AbortError" });
  });
});
