import { expect, it } from "vitest";
import { hashShareToken } from "@/lib/share-links-server";
import { findPublicShareFile } from "./public-share-files";

type Tables = Record<string, Array<Record<string, unknown>>>;
const NOW = Date.parse("2026-12-28T12:00:00Z");
const link = {
  token_hash: hashShareToken("token-1"),
  walkthrough_id: "walk-1",
  revoked_at: null,
  expires_at: "2026-12-30T00:00:00Z",
  walkthroughs: { deleted_at: null, page_order: [{ floorId: "f1", pageIndex: 3, hidden: true }, { floorId: "f1", pageIndex: 0 }] },
};
const tables: Tables = {
  share_links: [link],
  floor_assets: [
    { walkthrough_id: "walk-1", storage_path: "plan.pdf", format: "pdf", original_filename: "Level 1.pdf", deleted_at: null, floors: { deleted_at: null } },
    { walkthrough_id: "walk-1", storage_path: "old.pdf", format: "pdf", original_filename: "Old.pdf", deleted_at: "2026-12-01T00:00:00Z", floors: { deleted_at: null } },
    { walkthrough_id: "walk-2", storage_path: "other.pdf", format: "pdf", original_filename: "Other.pdf", deleted_at: null, floors: { deleted_at: null } },
  ],
  media_assets: [
    { walkthrough_id: "walk-1", storage_path: "walk.jpg", kind: "photo", deleted_at: null, nodes: null },
    { walkthrough_id: "walk-1", storage_path: "seen.jpg", kind: "photo", deleted_at: null, nodes: { floor_id: "f1", page_index: null } },
    { walkthrough_id: "walk-1", storage_path: "deleted-page.jpg", kind: "photo", deleted_at: null, nodes: { floor_id: "f1", page_index: 3 } },
  ],
  node_types: [
    { id: "camera", icon_storage_path: "camera.png", deleted_at: null },
    { id: "door", icon_storage_path: "door.png", deleted_at: null },
    { id: "reader", icon_storage_path: "reader.png", deleted_at: null },
  ],
  nodes: [
    { walkthrough_id: "walk-1", node_type_id: "camera", floor_id: "f1", page_index: 0, deleted_at: null },
    { walkthrough_id: "walk-1", node_type_id: "reader", floor_id: "f1", page_index: 3, deleted_at: null },
    { walkthrough_id: "walk-2", node_type_id: "door", floor_id: "f9", page_index: 0, deleted_at: null },
  ],
};

function admin(rows: Tables, error: { message: string } | null = null) {
  const value = (row: Record<string, unknown>, path: string) =>
    path.split(".").reduce<unknown>((at, key) => (at as Record<string, unknown> | null)?.[key], row);
  return {
    // Any call that counts a view would go through here.
    rpc: () => { throw new Error("counted as a view"); },
    from(table: string) {
      let kept = rows[table] ?? [];
      const query = {
        select: () => query,
        limit: () => query,
        eq: (path: string, want: unknown) => { kept = kept.filter((row) => value(row, path) === want); return query; },
        is: (path: string, want: unknown) => { kept = kept.filter((row) => value(row, path) === want); return query; },
        in: (path: string, want: unknown[]) => { kept = kept.filter((row) => want.includes(value(row, path))); return query; },
        maybeSingle: async () => ({ data: error ? null : kept[0] ?? null, error }),
        then: (done: (answer: unknown) => unknown) => done({ data: error ? null : kept, error }),
      };
      return query;
    },
  } as never;
}
const find = (path: string, rows = tables, token = "token-1") => findPublicShareFile(admin(rows), token, path, NOW);

it("hands out the walk's plans and media without counting a view", async () => {
  expect(await find("plan.pdf")).toEqual({ of: "plan", format: "pdf", filename: "Level 1.pdf" });
  expect(await find("walk.jpg")).toEqual({ of: "media", kind: "photo" });
  expect(await find("seen.jpg")).toEqual({ of: "media", kind: "photo" });
});

it("hands out nothing deleted, of another walk, or on a deleted page", async () => {
  for (const path of ["old.pdf", "other.pdf", "deleted-page.jpg", "transcript.txt"]) expect(await find(path)).toBeNull();
});

it("hands out the icon of a Category the walk's Nodes use, and of no other", async () => {
  expect(await find("camera.png")).toEqual({ of: "category" });
  expect(await find("door.png")).toBeNull();
  expect(await find("reader.png")).toBeNull();
});

it("hands out nothing once the link is off, over, unknown or its walk is deleted", async () => {
  expect(await find("plan.pdf", tables, "token-2")).toBeNull();
  for (const change of [
    { revoked_at: "2026-12-28T00:00:00Z" },
    { expires_at: "2026-12-28T11:59:59Z" },
    { expires_at: null },
    { walkthroughs: { ...link.walkthroughs, deleted_at: "2026-12-28T00:00:00Z" } },
  ]) expect(await find("plan.pdf", { ...tables, share_links: [{ ...link, ...change }] })).toBeNull();
});

it("says when the database could not answer", async () => {
  await expect(findPublicShareFile(admin(tables, { message: "down" }), "token-1", "plan.pdf", NOW)).rejects.toMatchObject({ message: "down" });
});
