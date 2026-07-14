import { beforeEach, describe, expect, it, vi } from "vitest";

const { resolveWalkthroughAccessMock } = vi.hoisted(() => ({
  resolveWalkthroughAccessMock: vi.fn(),
}));

vi.mock("@/lib/walkthrough-access", () => ({
  resolveWalkthroughAccess: resolveWalkthroughAccessMock,
}));

import { authorizeWalkthroughAction } from "./walkthrough-action-access";

const supabase = {} as Parameters<
  typeof authorizeWalkthroughAction
>[0]["supabase"];

describe("authorizeWalkthroughAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveWalkthroughAccessMock.mockResolvedValue({
      walkthroughId: "walkthrough-1",
      ownerId: "owner-1",
      organizationId: "organization-1",
      actorId: "member-1",
      actorRole: "member",
      canRead: true,
      canWrite: true,
      canManage: false,
    });
  });

  it("returns canonical parent metadata for an allowed collaborator write", async () => {
    await expect(
      authorizeWalkthroughAction({
        supabase,
        userId: "member-1",
        walkthroughId: "walkthrough-1",
        permission: "write",
      }),
    ).resolves.toMatchObject({
      actorId: "member-1",
      ownerId: "owner-1",
      organizationId: "organization-1",
    });
  });

  it("does not let a regular member manage the walkthrough", async () => {
    await expect(
      authorizeWalkthroughAction({
        supabase,
        userId: "member-1",
        walkthroughId: "walkthrough-1",
        permission: "manage",
      }),
    ).resolves.toBeNull();
  });

  it("fails closed on actor mismatch and provider errors", async () => {
    await expect(
      authorizeWalkthroughAction({
        supabase,
        userId: "other-user",
        walkthroughId: "walkthrough-1",
        permission: "read",
      }),
    ).resolves.toBeNull();

    resolveWalkthroughAccessMock.mockRejectedValueOnce(
      new Error("provider details"),
    );
    await expect(
      authorizeWalkthroughAction({
        supabase,
        userId: "member-1",
        walkthroughId: "walkthrough-1",
        permission: "write",
      }),
    ).resolves.toBeNull();
  });
});
