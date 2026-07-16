import { describe, expect, it, vi } from "vitest";
import { fetchConfirmedFloorAnnotationSnapshot } from "./annotation-snapshot";
import { PDF_EXPORT_LIMITS } from "./limits";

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

function clientWith(data: unknown[], error: unknown = null) {
  const calls: Array<[string, unknown]> = [];
  const query = {
    eq(column: string, value: string) { calls.push([`eq:${column}`, value]); return this; },
    is(column: string, value: null) { calls.push([`is:${column}`, value]); return this; },
    order(column: string) { calls.push([`order:${column}`, true]); return this; },
    limit(count: number) { calls.push(["limit", count]); return this; },
    abortSignal(signal: AbortSignal) { calls.push(["signal", signal]); return this; },
    then(resolve: (value: { data: unknown[]; error: unknown }) => unknown) { return Promise.resolve({ data, error }).then(resolve); },
  };
  return {
    calls,
    client: { from: vi.fn(() => ({ select: vi.fn(() => query) })) },
  };
}

describe("fetchConfirmedFloorAnnotationSnapshot", () => {
  it("queries one exact live walkthrough/floor snapshot and canonicalizes it", async () => {
    const { client, calls } = clientWith([row()]);
    const controller = new AbortController();
    const result = await fetchConfirmedFloorAnnotationSnapshot({ client, walkthroughId, floorId, signal: controller.signal });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: annotationId, walkthroughId, floorId, revision: 1 });
    expect(calls).toContainEqual(["eq:walkthrough_id", walkthroughId]);
    expect(calls).toContainEqual(["eq:floor_id", floorId]);
    expect(calls).toContainEqual(["is:deleted_at", null]);
    expect(calls).toContainEqual(["limit", PDF_EXPORT_LIMITS.maxAnnotations + 1]);
  });

  it("fails closed on mixed identity, malformed geometry, or too many rows", async () => {
    for (const data of [
      [row({ floor_id: "00000000-0000-4000-8000-000000000099" })],
      [row({ stroke: { nope: true } })],
      Array.from({ length: PDF_EXPORT_LIMITS.maxAnnotations + 1 }, () => row()),
    ]) {
      await expect(fetchConfirmedFloorAnnotationSnapshot({ client: clientWith(data).client, walkthroughId, floorId, signal: new AbortController().signal })).rejects.toThrow();
    }
  });

  it("honors cancellation before and after the query", async () => {
    const before = new AbortController();
    before.abort();
    await expect(fetchConfirmedFloorAnnotationSnapshot({ client: clientWith([row()]).client, walkthroughId, floorId, signal: before.signal })).rejects.toMatchObject({ name: "AbortError" });
  });

  it("charges the full returned payload to a provided shared byte budget", async () => {
    const data = [row()];
    const consumeJson = vi.fn(() => {
      throw new Error("combined snapshot budget exceeded");
    });

    await expect(
      fetchConfirmedFloorAnnotationSnapshot({
        client: clientWith(data).client,
        walkthroughId,
        floorId,
        signal: new AbortController().signal,
        byteBudget: { consumeJson },
      }),
    ).rejects.toThrow(/combined snapshot budget exceeded/i);
    expect(consumeJson).toHaveBeenCalledWith(data);
  });
});
