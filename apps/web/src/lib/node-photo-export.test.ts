import { describe, expect, it, vi } from "vitest";
import { loadNodeExportPhotos, type NodePhotoClient } from "./node-photo-export";

type Row = { node_id: string; storage_path: string; captured_at_ms: number };

function fakeClient(rows: Row[], { failPaths = new Set<string>(), queryError = false } = {}) {
  const filters: Record<string, unknown> = {};
  const downloads: string[] = [];
  const query = {
    select: () => query,
    eq: (column: string, value: string) => { filters[column] = value; return query; },
    is: () => query,
    in: (_column: string, values: string[]) => { filters.ids = values; return query; },
    order: () => Object.assign(query, {
      then: (resolve: (value: { data: unknown; error: unknown }) => void) => resolve(queryError
        ? { data: null, error: new Error("down") }
        : { data: rows.filter((row) => (filters.ids as string[]).includes(row.node_id)), error: null }),
    }),
  };
  const client = {
    from: () => query,
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          expect(bucket).toBe("walkthrough-assets");
          downloads.push(path);
          return failPaths.has(path) ? { data: null, error: new Error("gone") } : { data: new Blob([path]), error: null };
        },
      }),
    },
  } as unknown as NodePhotoClient;
  return { client, filters, downloads };
}

const decode = vi.fn(async (_blob: Blob, path: string) => ({ jpeg: new TextEncoder().encode(path), width: 4, height: 3 }));
const limits = { perNode: 2, total: 3, maxMs: 10_000, concurrency: 2 };

describe("loadNodeExportPhotos (#844)", () => {
  it("reads each Node's photos, oldest first, from this walk only", async () => {
    const { client, filters } = fakeClient([
      { node_id: "a", storage_path: "a1.jpg", captured_at_ms: 1 },
      { node_id: "a", storage_path: "a2.jpg", captured_at_ms: 2 },
      { node_id: "b", storage_path: "b1.heic", captured_at_ms: 3 },
    ]);
    const result = await loadNodeExportPhotos({ client, walkthroughId: "walk-1", nodeIds: ["a", "b", "a"], decode, limits });
    expect(filters).toMatchObject({ walkthrough_id: "walk-1", kind: "photo", ids: ["a", "b"] });
    expect([...result.photos.get("a")!].map((photo) => new TextDecoder().decode(photo.jpeg))).toEqual(["a1.jpg", "a2.jpg"]);
    expect(result.photos.get("b")).toHaveLength(1);
    expect(result.leftOut.size).toBe(0);
  });

  it("counts what goes past the limits, or can't be read, as left out", async () => {
    const { client, downloads } = fakeClient([
      { node_id: "a", storage_path: "a1.jpg", captured_at_ms: 1 },
      { node_id: "a", storage_path: "a2.jpg", captured_at_ms: 2 },
      { node_id: "a", storage_path: "a3.jpg", captured_at_ms: 3 },
      { node_id: "b", storage_path: "b1.jpg", captured_at_ms: 4 },
      { node_id: "c", storage_path: "c1.jpg", captured_at_ms: 5 },
    ], { failPaths: new Set(["b1.jpg"]) });
    const result = await loadNodeExportPhotos({ client, walkthroughId: "w", nodeIds: ["a", "b", "c"], decode, limits });
    expect(downloads.sort()).toEqual(["a1.jpg", "a2.jpg", "b1.jpg"]);
    expect(result.photos.get("a")).toHaveLength(2);
    expect(result.photos.has("b")).toBe(false);
    expect(Object.fromEntries(result.leftOut)).toEqual({ a: 1, b: 1, c: 1 });
  });

  // KAL-1005: 4 of a device's 12 photos were in the file.
  it("reads all twelve photos of a device, and shares the room out when a walk has too many", async () => {
    const shots = (id: string, count: number) =>
      Array.from({ length: count }, (_, index) => ({ node_id: id, storage_path: `${id}${index}.jpg`, captured_at_ms: index }));
    const all = await loadNodeExportPhotos({
      client: fakeClient(shots("a", 12)).client, walkthroughId: "w", nodeIds: ["a"], decode,
    });
    expect(all.photos.get("a")).toHaveLength(12);
    expect(all.leftOut.size).toBe(0);

    const many = await loadNodeExportPhotos({
      client: fakeClient([...shots("a", 12), ...shots("b", 3)]).client, walkthroughId: "w", nodeIds: ["a", "b"], decode,
      limits: { ...limits, perNode: 200, total: 10 },
    });
    expect(many.photos.get("b")).toHaveLength(3);
    expect(many.photos.get("a")).toHaveLength(7);
    expect(Object.fromEntries(many.leftOut)).toEqual({ a: 5 });
  });

  it("stops loading when time is up and says how many it left", async () => {
    let clock = 0;
    const slowDecode = vi.fn(async (_blob: Blob, path: string) => {
      clock += 6_000;
      return { jpeg: new TextEncoder().encode(path), width: 1, height: 1 };
    });
    const { client } = fakeClient([
      { node_id: "a", storage_path: "a1.jpg", captured_at_ms: 1 },
      { node_id: "a", storage_path: "a2.jpg", captured_at_ms: 2 },
      { node_id: "b", storage_path: "b1.jpg", captured_at_ms: 3 },
    ]);
    const result = await loadNodeExportPhotos({
      client, walkthroughId: "w", nodeIds: ["a", "b"], decode: slowDecode,
      limits: { ...limits, concurrency: 1, maxMs: 10_000 }, now: () => clock,
    });
    // The photo being drawn when time runs out is kept; none starts after.
    expect(result.photos.get("a")).toHaveLength(2);
    expect(Object.fromEntries(result.leftOut)).toEqual({ b: 1 });
  });

  it("goes on without photos when they can't be listed", async () => {
    const { client } = fakeClient([], { queryError: true });
    const result = await loadNodeExportPhotos({ client, walkthroughId: "w", nodeIds: ["a"], decode, limits });
    expect(result.photos.size).toBe(0);
  });

  it("asks for nothing when there are no Nodes", async () => {
    const from = vi.fn();
    const result = await loadNodeExportPhotos({ client: { from } as unknown as NodePhotoClient, walkthroughId: "w", nodeIds: [] });
    expect(from).not.toHaveBeenCalled();
    expect(result.photos.size).toBe(0);
  });
});

describe("loadNodeExportPhotos never waits past its time (#844 review)", () => {
  it("leaves out a download that never answers", async () => {
    const { client } = fakeClient([
      { node_id: "a", storage_path: "a1.jpg", captured_at_ms: 1 },
      { node_id: "b", storage_path: "b1.jpg", captured_at_ms: 2 },
    ]);
    const stuck = client.storage.from("walkthrough-assets");
    const storage = {
      from: () => ({
        download: (path: string) => (path === "a1.jpg" ? new Promise<never>(() => {}) : stuck.download(path)),
      }),
    };
    const started = Date.now();
    const result = await loadNodeExportPhotos({
      client: { ...client, from: client.from, storage } as unknown as NodePhotoClient,
      walkthroughId: "w", nodeIds: ["a", "b"], decode, limits: { ...limits, maxMs: 200 },
    });
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(result.photos.get("b")).toHaveLength(1);
    expect(Object.fromEntries(result.leftOut)).toEqual({ a: 1 });
  });

  it("stops adding photos past the byte limit", async () => {
    const { client } = fakeClient([
      { node_id: "a", storage_path: "a1.jpg", captured_at_ms: 1 },
      { node_id: "b", storage_path: "b1.jpg", captured_at_ms: 2 },
    ]);
    const result = await loadNodeExportPhotos({
      client, walkthroughId: "w", nodeIds: ["a", "b"], decode,
      limits: { ...limits, concurrency: 1, maxBytes: 7 },
    });
    expect(result.photos.get("a")).toHaveLength(1);
    expect(Object.fromEntries(result.leftOut)).toEqual({ b: 1 });
  });
});
