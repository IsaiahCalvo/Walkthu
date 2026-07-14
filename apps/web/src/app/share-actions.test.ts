// SHARE-01 / SHARE-02 — server-action access tests for share link
// management. The pure-function token / expiry-label tests live in
// lib/share-links.test.ts; this file exercises the action surface with a
// minimal Supabase mock to confirm:
//   - revokeShareLinkAction requires canonical manage access and returns a
//     clean error when the row is not visible to the caller.
//   - createShareLinkAction inserts the expected row shape.

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT: ${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1", email: "test@example.com" })),
  getCurrentUser: vi.fn(async () => ({
    id: "user-1",
    email: "test@example.com",
  })),
}));

const mockAuthorizeWalkthroughAction = vi.hoisted(() => vi.fn());
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: mockAuthorizeWalkthroughAction,
}));

// Configurable terminal results — each test rewires these per scenario.
type SbResult<T> = { data: T | null; error: { message: string } | null };

// Insert into share_links, returning the new row.
const mockShareInsertSingle = vi.fn(
  async (): Promise<
    SbResult<{
      id: string;
      walkthrough_id: string;
      token_prefix: string;
      expires_at: string | null;
      revoked_at: string | null;
      view_count: number;
      last_viewed_at: string | null;
      created_at: string;
    }>
  > => ({
    data: {
      id: "link-1",
      walkthrough_id: "wt-1",
      token_prefix: "abc123to",
      expires_at: null,
      revoked_at: null,
      view_count: 0,
      last_viewed_at: null,
      created_at: "2026-04-30T12:00:00Z",
    },
    error: null,
  }),
);

// Update + select + maybeSingle for revoke.
const mockShareRevokeMaybeSingle = vi.fn(
  async (): Promise<SbResult<{ id: string }>> => ({
    data: { id: "link-1" },
    error: null,
  }),
);

const mockShareLookupMaybeSingle = vi.fn(
  async (): Promise<SbResult<{ walkthrough_id: string }>> => ({
    data: { walkthrough_id: "wt-1" },
    error: null,
  }),
);

const mockInviteLookupMaybeSingle = vi.fn(
  async (): Promise<SbResult<{ id: string }>> => ({
    data: { id: "invite-1" },
    error: null,
  }),
);
const mockInviteUpdateEq = vi.fn(async () => ({ error: null }));
const mockInviteUpdate = vi.fn((patch: unknown) => {
  void patch;
  return { eq: mockInviteUpdateEq };
});
const mockInviteInsert = vi.fn(async (row: unknown) => {
  void row;
  return { error: null };
});

const mockShareInsert = vi.fn((row: unknown) => {
  void row;
  return {
    select: () => ({
      single: mockShareInsertSingle,
    }),
  };
});

const mockFrom = vi.fn((table: string) => {
  if (table === "share_links") {
    return {
      // Lookup chain: .select(cols).eq('id', id).maybeSingle()
      select: () => ({
        eq: () => ({ maybeSingle: mockShareLookupMaybeSingle }),
      }),
      // Insert chain: .insert(row).select(cols).single()
      insert: mockShareInsert,
      // Revoke chain: .update(patch).eq.eq.is.select.maybeSingle
      update: () => ({
        eq: () => ({
          eq: () => ({
            is: () => ({
              select: () => ({
                maybeSingle: mockShareRevokeMaybeSingle,
              }),
            }),
          }),
        }),
      }),
    };
  }
  if (table === "walkthrough_shares") {
    return {
      select: () => ({
        eq: () => ({
          eq: () => ({ maybeSingle: mockInviteLookupMaybeSingle }),
        }),
      }),
      update: mockInviteUpdate,
      insert: mockInviteInsert,
    };
  }
  return {};
});

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
  })),
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(() => ({
    from: mockFrom,
  })),
}));

// NEXT_PUBLIC_APP_URL drives the URL the action returns.
process.env.NEXT_PUBLIC_APP_URL = "http://test.local";

import {
  createShareLinkAction,
  inviteViewerAction,
  revokeShareLinkAction,
} from "./actions";

const managerAccess = {
  walkthroughId: "wt-1",
  ownerId: "historical-owner",
  organizationId: "org-1",
  actorId: "user-1",
  actorRole: "admin",
  canRead: true,
  canWrite: true,
  canManage: true,
};

describe("createShareLinkAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthorizeWalkthroughAction.mockResolvedValue(managerAccess);
    mockShareInsertSingle.mockResolvedValue({
      data: {
        id: "link-1",
        walkthrough_id: "wt-1",
        token_prefix: "abc123to",
        expires_at: null,
        revoked_at: null,
        view_count: 0,
        last_viewed_at: null,
        created_at: "2026-04-30T12:00:00Z",
      },
      error: null,
    });
  });

  it("rejects never-expiring links", async () => {
    const out = await createShareLinkAction({
      walkthroughId: "wt-1",
      expiryPolicy: "never",
    });
    expect(out).toEqual({
      ok: false,
      reason: "Share links must expire within 30 days.",
    });
  });

  it("rejects past custom expiry", async () => {
    const past = new Date(Date.now() - 1000).toISOString();
    const out = await createShareLinkAction({
      walkthroughId: "wt-1",
      expiryPolicy: { customExpiresAt: past },
    });
    expect(out.ok).toBe(false);
  });

  it("rejects when the caller cannot manage the walkthrough", async () => {
    mockAuthorizeWalkthroughAction.mockResolvedValueOnce(null);
    const out = await createShareLinkAction({
      walkthroughId: "someone-elses-wt",
      expiryPolicy: "7d",
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("Walkthrough not found.");
  });

  it("stores a token hash and returns the raw token only in the create response", async () => {
    const out = await createShareLinkAction({
      walkthroughId: "wt-1",
      expiryPolicy: "7d",
    });

    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.link.token).toHaveLength(32);
      expect(out.link.url).toBe(`http://test.local/shared/${out.link.token}`);
      expect(out.link.tokenPrefix).toBe(out.link.token?.slice(0, 8));
    }
    expect(mockShareInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        owner_id: "user-1",
        walkthrough_id: "wt-1",
        token_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
        token_prefix: expect.stringMatching(/^[A-Za-z0-9_-]{8}$/),
        expires_at: expect.any(String),
      }),
    );
    expect(mockShareInsert.mock.calls[0]?.[0]).not.toHaveProperty("token");
  });
});

describe("revokeShareLinkAction — manage-access check", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockShareLookupMaybeSingle.mockResolvedValue({
      data: { walkthrough_id: "wt-1" },
      error: null,
    });
    mockAuthorizeWalkthroughAction.mockResolvedValue(managerAccess);
    mockShareRevokeMaybeSingle.mockResolvedValue({
      data: { id: "link-1" },
      error: null,
    });
  });

  it("returns ok when revoke succeeds", async () => {
    const out = await revokeShareLinkAction({ shareLinkId: "link-1" });
    expect(out).toEqual({ ok: true });
  });

  it("returns 'not found' when the row is not visible to the caller", async () => {
    mockShareLookupMaybeSingle.mockResolvedValueOnce({
      data: null,
      error: null,
    });
    const out = await revokeShareLinkAction({ shareLinkId: "not-yours" });
    expect(out.ok).toBe(false);
    if (!out.ok)
      expect(out.reason).toBe("Share link not found or already revoked.");
  });

  it("returns missing-reference error when shareLinkId is empty", async () => {
    const out = await revokeShareLinkAction({ shareLinkId: "" });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("Missing share link reference.");
  });
});

describe("inviteViewerAction — manager attribution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthorizeWalkthroughAction.mockResolvedValue(managerAccess);
    mockInviteLookupMaybeSingle.mockResolvedValue({
      data: { id: "invite-1" },
      error: null,
    });
    mockInviteUpdateEq.mockResolvedValue({ error: null });
    mockInviteInsert.mockResolvedValue({ error: null });
  });

  it("reactivates an existing invite without rewriting its creator", async () => {
    const formData = new FormData();
    formData.set("walkthroughId", "wt-1");
    formData.set("inviteeEmail", "viewer@example.com");

    await expect(inviteViewerAction(formData)).rejects.toThrow(
      "NEXT_REDIRECT: /walkthroughs/wt-1",
    );
    expect(mockInviteUpdate).toHaveBeenCalledWith({
      role: "viewer",
      revoked_at: null,
    });
    expect(mockInviteUpdate.mock.calls[0]?.[0]).not.toHaveProperty("owner_id");
    expect(mockInviteUpdateEq).toHaveBeenCalledWith("id", "invite-1");
    expect(mockInviteInsert).not.toHaveBeenCalled();
  });

  it("attributes a new invite to the manager who creates it", async () => {
    mockInviteLookupMaybeSingle.mockResolvedValueOnce({
      data: null,
      error: null,
    });
    const formData = new FormData();
    formData.set("walkthroughId", "wt-1");
    formData.set("inviteeEmail", "new@example.com");

    await expect(inviteViewerAction(formData)).rejects.toThrow(
      "NEXT_REDIRECT: /walkthroughs/wt-1",
    );
    expect(mockInviteInsert).toHaveBeenCalledWith({
      walkthrough_id: "wt-1",
      owner_id: "user-1",
      invitee_email: "new@example.com",
      role: "viewer",
      revoked_at: null,
    });
  });
});
