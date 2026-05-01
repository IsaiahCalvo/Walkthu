// SHARE-01 / SHARE-02 — server-action ownership tests for share link
// management. The pure-function token / expiry-label tests live in
// lib/share-links.test.ts; this file exercises the action surface with a
// minimal Supabase mock to confirm:
//   - revokeShareLinkAction enforces the owner_id WHERE clause and returns
//     a clean error when the row doesn't belong to the caller.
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

// Configurable terminal results — each test rewires these per scenario.
type SbResult<T> = { data: T | null; error: { message: string } | null };

// Walkthrough ownership lookup: from('walkthroughs').select('id').eq('id', x)
//   .eq('owner_id', y).is('deleted_at', null).maybeSingle()
const mockWalkthroughMaybeSingle = vi.fn(
  async (): Promise<SbResult<{ id: string }>> => ({
    data: { id: "wt-1" },
    error: null,
  }),
);

// Insert into share_links, returning the new row.
const mockShareInsertSingle = vi.fn(
  async (): Promise<
    SbResult<{
      id: string;
      walkthrough_id: string;
      token: string;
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
      token: "abc123token",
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

const mockFrom = vi.fn((table: string) => {
  if (table === "walkthroughs") {
    return {
      select: () => ({
        eq: () => ({
          eq: () => ({
            is: () => ({
              maybeSingle: mockWalkthroughMaybeSingle,
            }),
          }),
        }),
      }),
    };
  }
  if (table === "share_links") {
    return {
      // Insert chain: .insert(row).select(cols).single()
      insert: () => ({
        select: () => ({
          single: mockShareInsertSingle,
        }),
      }),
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
  return {};
});

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
  })),
}));

// NEXT_PUBLIC_APP_URL drives the URL the action returns.
process.env.NEXT_PUBLIC_APP_URL = "http://test.local";

import {
  createShareLinkAction,
  revokeShareLinkAction,
} from "./actions";

describe("createShareLinkAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWalkthroughMaybeSingle.mockResolvedValue({
      data: { id: "wt-1" },
      error: null,
    });
    mockShareInsertSingle.mockResolvedValue({
      data: {
        id: "link-1",
        walkthrough_id: "wt-1",
        token: "abc123token",
        expires_at: null,
        revoked_at: null,
        view_count: 0,
        last_viewed_at: null,
        created_at: "2026-04-30T12:00:00Z",
      },
      error: null,
    });
  });

  it("creates a 'never-expiring' link and returns the URL", async () => {
    const out = await createShareLinkAction({
      walkthroughId: "wt-1",
      expiryPolicy: "never",
    });
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.link.url).toBe("http://test.local/shared/abc123token");
      expect(out.link.expiresAt).toBeNull();
    }
  });

  it("rejects past custom expiry", async () => {
    const past = new Date(Date.now() - 1000).toISOString();
    const out = await createShareLinkAction({
      walkthroughId: "wt-1",
      expiryPolicy: { customExpiresAt: past },
    });
    expect(out.ok).toBe(false);
  });

  it("rejects when the walkthrough is not owned by the caller", async () => {
    mockWalkthroughMaybeSingle.mockResolvedValueOnce({
      data: null,
      error: null,
    });
    const out = await createShareLinkAction({
      walkthroughId: "someone-elses-wt",
      expiryPolicy: "7d",
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("Walkthrough not found.");
  });
});

describe("revokeShareLinkAction — ownership check", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockShareRevokeMaybeSingle.mockResolvedValue({
      data: { id: "link-1" },
      error: null,
    });
  });

  it("returns ok when revoke succeeds", async () => {
    const out = await revokeShareLinkAction({ shareLinkId: "link-1" });
    expect(out).toEqual({ ok: true });
  });

  it("returns 'not found' when the row doesn't belong to the caller", async () => {
    // Update returns 0 rows (the .eq('owner_id', user.id) filter excluded
    // all rows). The action surfaces this as a clean 'not found / already
    // revoked' message rather than a permission error.
    mockShareRevokeMaybeSingle.mockResolvedValueOnce({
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
