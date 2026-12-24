import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  existing: [] as Array<{ name: string; sort_order: number }>,
  inserted: [] as Array<Record<string, unknown>>,
  canWrite: true,
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(async () => ({ id: "user-1" })) }));
vi.mock("@/lib/library-link", () => ({ linkCategoryToLibrary: vi.fn() }));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: vi.fn(async ({ walkthroughId }: { walkthroughId: string }) =>
    db.canWrite ? { walkthroughId } : null,
  ),
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: () => ({
      select: () => ({ eq: () => ({ is: async () => ({ data: db.existing, error: null }) }) }),
      insert: (row: Record<string, unknown>) => {
        db.inserted.push(row);
        return { select: () => ({ single: async () => ({ data: { id: "new-1" }, error: null }) }) };
      },
    }),
  })),
}));

import { createWalkthroughNodeTypeAction } from "./template-actions";

beforeEach(() => {
  db.existing = [{ name: "Camera", sort_order: 4 }];
  db.inserted = [];
  db.canWrite = true;
});

it("makes the Category in the walk, last in its list, and in no Template", async () => {
  expect(
    await createWalkthroughNodeTypeAction({ walkthroughId: "w", name: " Intercom ", color: "#dc2626" }),
  ).toEqual({ ok: true, nodeTypeId: "new-1" });
  expect(db.inserted).toEqual([
    expect.objectContaining({
      owner_id: "user-1",
      walkthrough_id: "w",
      template_id: null,
      name: "Intercom",
      color: "#dc2626",
      sort_order: 5,
    }),
  ]);
});

it("refuses a second one of the same name, and anyone who can't edit the walk", async () => {
  expect((await createWalkthroughNodeTypeAction({ walkthroughId: "w", name: "camera" })).ok).toBe(false);
  db.canWrite = false;
  expect(await createWalkthroughNodeTypeAction({ walkthroughId: "w", name: "Intercom" })).toEqual({
    ok: false,
    reason: "Walkthrough not found.",
  });
  expect(db.inserted).toEqual([]);
});
