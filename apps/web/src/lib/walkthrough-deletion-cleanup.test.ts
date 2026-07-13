import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { purgeDeletedWalkthroughs } from "./walkthrough-deletion-cleanup";

const claim = {
  walkthrough_id: "walkthrough-1",
  owner_id: "owner-1",
  storage_owner_ids: ["owner-1", "member-1"],
  purge_claim_id: "claim-1",
};

const mocks = {
  rpc: vi.fn(),
  list: vi.fn(),
  remove: vi.fn(),
  range: vi.fn(),
};

const admin = {
  rpc: mocks.rpc,
  from: () => ({
    select: () => ({
      eq: () => ({ range: mocks.range }),
    }),
  }),
  storage: {
    from: () => ({ list: mocks.list, remove: mocks.remove }),
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "claim_walkthrough_deletion_purges") {
      return { data: [claim], error: null };
    }
    if (name === "complete_walkthrough_deletion_purge") {
      return { data: true, error: null };
    }
    return { data: true, error: null };
  });
  mocks.range.mockResolvedValue({ data: [], error: null });
  mocks.list.mockImplementation(async (folder: string) => ({
    data: folder === "owner-1/walkthroughs/walkthrough-1"
      ? [{ id: "file-1", name: "late-staging.m4a" }]
      : [],
    error: null,
  }));
  mocks.remove.mockResolvedValue({ data: [], error: null });
});

describe("deferred walkthrough purge", () => {
  it("removes the retained namespace before atomically completing the cascade", async () => {
    const result = await purgeDeletedWalkthroughs(admin as never);

    expect(result).toEqual({ claimed: 1, purged: 1, failed: 0 });
    expect(mocks.remove).toHaveBeenCalledWith([
      "owner-1/walkthroughs/walkthrough-1/late-staging.m4a",
    ]);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "complete_walkthrough_deletion_purge",
      {
        p_walkthrough_id: "walkthrough-1",
        p_purge_claim_id: "claim-1",
      },
    );
    expect(mocks.remove.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.rpc.mock.invocationCallOrder.at(-1)!,
    );
  });

  it("releases the purge lease when Storage cleanup fails", async () => {
    mocks.remove.mockResolvedValueOnce({
      data: null,
      error: { message: "storage unavailable" },
    });

    const result = await purgeDeletedWalkthroughs(admin as never);

    expect(result).toEqual({ claimed: 1, purged: 0, failed: 1 });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "release_walkthrough_deletion_purge",
      {
        p_walkthrough_id: "walkthrough-1",
        p_purge_claim_id: "claim-1",
      },
    );
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      "complete_walkthrough_deletion_purge",
      expect.anything(),
    );
  });
});
