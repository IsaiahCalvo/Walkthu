import { describe, expect, it, vi } from "vitest";
import { type R2SweepClient, sweepR2Copies } from "./r2-sweep";

const config = {
  endpoint: "https://acct.r2.cloudflarestorage.com",
  bucket: "b",
  accessKeyId: "id",
  secretAccessKey: "secret",
  region: "auto",
};

function fakeClient(rows: { path: string; queued_at: string }[], reserve = true) {
  const deleted: { table: string; filters: [string, unknown][] }[] = [];
  const client = {
    rpc: vi.fn(async () => ({ data: reserve, error: null })),
    from: (table: string) => ({
      select: () => ({
        order: () => ({ limit: async () => ({ data: rows, error: null }) }),
      }),
      delete: () => {
        const entry = { table, filters: [] as [string, unknown][] };
        deleted.push(entry);
        const chain = {
          eq: (column: string, value: unknown) => {
            entry.filters.push([column, value]);
            return chain;
          },
          then: (resolve: (v: { error: null }) => unknown) => resolve({ error: null }),
        };
        return chain;
      },
    }),
  };
  return { client: client as unknown as R2SweepClient, deleted, rpc: client.rpc };
}

describe("sweepR2Copies", () => {
  it("is off without R2 config", async () => {
    const { client, rpc } = fakeClient([]);
    expect(await sweepR2Copies(client, null)).toMatchObject({ enabled: false, cors: "off" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("deletes queued copies, frees their bytes and clears the queue", async () => {
    const { client, deleted } = fakeClient([{ path: "w/1/a.m4a", queued_at: "t1" }]);
    const remove = vi.fn(async () => {});
    const putCors = vi.fn(async () => {});
    const summary = await sweepR2Copies(client, config, { remove, putCors });
    expect(summary).toEqual({ enabled: true, found: 1, removed: 1, failed: 0, cors: "set" });
    expect(remove).toHaveBeenCalledWith(config, "walkthrough-assets/w/1/a.m4a");
    expect(deleted.map((d) => d.table)).toEqual(["r2_object_copies", "r2_object_deletes"]);
    expect(deleted[1].filters).toEqual([
      ["path", "w/1/a.m4a"],
      ["queued_at", "t1"],
    ]);
  });

  it("keeps the queue row when the R2 delete fails", async () => {
    const { client, deleted } = fakeClient([{ path: "w/1/a.m4a", queued_at: "t1" }]);
    const summary = await sweepR2Copies(client, config, {
      remove: async () => {
        throw new Error("R2 DELETE 500");
      },
      putCors: async () => {},
    });
    expect(summary).toMatchObject({ removed: 0, failed: 1 });
    expect(deleted).toHaveLength(0);
  });

  it("skips the CORS write when over the cap", async () => {
    const { client } = fakeClient([], false);
    const putCors = vi.fn(async () => {});
    expect((await sweepR2Copies(client, config, { putCors })).cors).toBe("over_budget");
    expect(putCors).not.toHaveBeenCalled();
  });
});
