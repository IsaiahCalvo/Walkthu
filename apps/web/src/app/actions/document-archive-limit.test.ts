// KAL-1017: Archive doesn't count against the Free plan, so a document that
// comes back must fit: a third one slipped past the limit of two.
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), count: 0, update: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/walkthrough-read-model/archived", () => ({ getArchivedWalkthroughs: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      const chain: Record<string, unknown> = {
        eq: () => chain, is: () => chain,
        select: () => chain,
        update: (values: unknown) => { mocks.update(values); return chain; },
        maybeSingle: async () => ({ data: { id: "x" }, error: null }),
        then: (done: (value: unknown) => void) => done({ count: mocks.count, error: null }),
      };
      return chain;
    },
  }),
}));

import { setDocumentArchived } from "./document-archive-actions";

const ID = "11111111-1111-4111-8111-111111111111";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue({ id: "u", accountPlan: "free" });
});

it("refuses to bring back a document past the Free plan, with the reason", async () => {
  mocks.count = 2;
  const result = await setDocumentArchived(ID, false);
  expect(result).toEqual({ ok: false, reason: expect.stringMatching(/^Free accounts are limited to 2 active documents/) });
  expect(mocks.update).not.toHaveBeenCalled();
});

it("restores with room, archives at the limit, and never stops a Pro account", async () => {
  mocks.count = 1;
  expect(await setDocumentArchived(ID, false)).toEqual({ ok: true });
  mocks.count = 2;
  expect(await setDocumentArchived(ID, true)).toEqual({ ok: true });
  mocks.user.mockResolvedValue({ id: "u", accountPlan: "pro" });
  expect(await setDocumentArchived(ID, false)).toEqual({ ok: true });
});
