import { beforeEach, expect, it, vi } from "vitest";
import { setDocumentArchived } from "./archive";
import { documentsForView } from "./walkthroughList";

const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), maybeSingle: vi.fn(), cache: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({ supabase: db }));
vi.mock("@/storage/localDatabase", () => ({ cacheArchiveState: db.cache }));

const doc = { id: "walk", owner_id: "me", name: "A", status: "draft", updated_at: "", address: null, default_floor_id: null };
beforeEach(() => { vi.clearAllMocks(); });

it("keeps legacy offline rows in Documents and shows only the owner's archive", () => {
  const old = { ...doc, id: "old", archived_at: "2026-02-01" };
  const recent = { ...doc, id: "recent", archived_at: "2026-08-01" };
  const list = [old, doc, recent, { ...old, owner_id: "other" }];
  expect(documentsForView(list, "me", false)).toEqual([doc]);
  expect(documentsForView(list, "me", true)).toEqual([recent, old]);
});

it("preserves offline content on rejected, missing or unauthorized archive requests", async () => {
  await expect(setDocumentArchived("other", doc, true)).rejects.toThrow(/owner/);
  expect(db.from).not.toHaveBeenCalled();
  db.maybeSingle.mockResolvedValueOnce({ data: null });
  await expect(setDocumentArchived("me", doc, true)).rejects.toThrow(/sync/);
  db.maybeSingle.mockRejectedValueOnce(new Error("Offline"));
  await expect(setDocumentArchived("me", doc, true)).rejects.toThrow("Offline");
  expect(db.cache).not.toHaveBeenCalled();
});

it("updates only the active owner's archive flag, then mirrors the acknowledged state", async () => {
  db.maybeSingle.mockResolvedValue({ data: { id: doc.id } });
  db.cache.mockResolvedValue(undefined);
  const stamp = await setDocumentArchived("me", doc, true);
  expect(db.eq).toHaveBeenCalledWith("owner_id", "me");
  expect(db.eq).toHaveBeenCalledWith("id", doc.id);
  expect(db.is).toHaveBeenCalledWith("deleted_at", null);
  expect(db.update).toHaveBeenCalledWith({ archived_at: stamp });
  expect(db.cache).toHaveBeenCalledWith("me", doc.id, stamp);
  await setDocumentArchived("me", doc, false);
  expect(db.cache).toHaveBeenLastCalledWith("me", doc.id, null);
});
