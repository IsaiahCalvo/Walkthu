// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bringBack } from "./restore-from-history";
import type { WalkHistoryRow } from "./walk-history";

const { mutate, asked } = vi.hoisted(() => ({ mutate: vi.fn(), asked: [] as string[][] }));

vi.mock("@/app/actions/annotation-actions", () => ({ mutateSavedAnnotationsAction: mutate }));
vi.mock("@/app/actions/media-actions", () => ({ restoreMediaAction: vi.fn() }));
vi.mock("@/app/actions/node-actions", () => ({ restoreNodeAction: vi.fn() }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => {
    let ids: string[] = [];
    const query = {
      from: () => query,
      select: () => query,
      eq: () => query,
      in: (_: string, wanted: string[]) => {
        ids = wanted;
        asked.push(wanted);
        return query;
      },
      not: async () => ({ data: ids.map((id) => ({ id, version: 2, stroke: {} })), error: null }),
    };
    return query;
  },
}));

const row = (count: number) =>
  ({
    action_type: "delete",
    annotation_type: "mark",
    mark_ids: Array.from({ length: count }, (_, at) => `mark-${at}`),
  }) as unknown as WalkHistoryRow;

describe("bringBack", () => {
  beforeEach(() => {
    asked.length = 0;
    mutate.mockReset();
    mutate.mockImplementation(async ({ operations }: { operations: { annotationId: string }[] }) => ({
      ok: true,
      annotations: operations.map((each) => ({ id: each.annotationId, stroke: {}, revision: 3, updatedAt: "now" })),
    }));
  });

  it("brings back 120 marks, as many at a time as the server takes", async () => {
    expect(await bringBack("walk", row(120))).toBeNull();
    expect(mutate.mock.calls.map(([call]) => call.operations.length)).toEqual([50, 50, 20]);
    expect(asked.flat()).toHaveLength(120);
  });

  it("says so when only some came back", async () => {
    mutate.mockResolvedValueOnce({ ok: true, annotations: [] }).mockResolvedValueOnce({ ok: false, reason: "No" });
    expect(await bringBack("walk", row(120))).toBe("Some marks came back, and up to 70 did not. Try again.");
  });
});
