import { beforeEach, expect, it, vi } from "vitest";
import { editCategoryAppearance, renameTemplate } from "./templateEdits";

const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), maybeSingle: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({ supabase: db }));

beforeEach(() => { vi.clearAllMocks(); });

it("renames only the active template owned by the current user", async () => {
  db.maybeSingle.mockResolvedValueOnce({ data: { id: "t1" } });
  expect(await renameTemplate("me", "t1", "  Office  ")).toEqual({ ok: true, id: "t1" });
  expect(db.update).toHaveBeenCalledWith({ name: "Office" });
  expect(db.eq).toHaveBeenCalledWith("owner_id", "me");
  expect(db.eq).toHaveBeenCalledWith("id", "t1");
  expect(db.is).toHaveBeenCalledWith("deleted_at", null);
});

it("scopes category edits to the template, excluding copied walkthrough types and custom images", async () => {
  db.maybeSingle.mockResolvedValue({ data: { id: "c1" } });
  expect((await editCategoryAppearance("me", "t1", "c1", " #AB76FE ", "DC")).ok).toBe(true);
  expect(db.update).toHaveBeenCalledWith({ color: "#ab76fe", glyph: "DC" });
  expect(db.eq).toHaveBeenCalledWith("template_id", "t1");
  expect(db.eq).toHaveBeenCalledWith("owner_id", "me");
  expect(db.eq).toHaveBeenCalledWith("id", "c1");
  expect(db.is).toHaveBeenCalledWith("walkthrough_id", null);
  expect(db.is).toHaveBeenCalledWith("deleted_at", null);
  await editCategoryAppearance("me", "t1", "c1", "");
  expect(db.update).toHaveBeenLastCalledWith({ color: null });
});

it("rejects invalid inputs locally and detects an inaccessible record", async () => {
  expect((await renameTemplate("me", "t1", "  ")).ok).toBe(false);
  expect((await editCategoryAppearance("me", "t1", "c1", "red")).ok).toBe(false);
  expect((await editCategoryAppearance("me", "t1", "c1", "#ffffff", "far too long")).ok).toBe(false);
  expect(db.from).not.toHaveBeenCalled();
  db.maybeSingle.mockResolvedValueOnce({ data: null });
  expect((await renameTemplate("me", "t1", "Office")).ok).toBe(false);
});
