import { describe, expect, it, vi, beforeEach } from "vitest";
import { notFound } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  RATE_LIMIT_POLICIES,
  limit,
  resetRateLimitStore,
} from "@/lib/rate-limit";
import SharedWalkthroughPage from "./page";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

// The page now derives the client IP via `next/headers` to rate-limit the
// public share render. Invoking the page function directly (outside a real Next
// request scope) needs this mock so `await headers()` resolves instead of
// throwing the work-unit-async-storage guard. An empty Headers routes to the
// UNKNOWN_IP_BUCKET, which stays far under the share-asset cap on first hit.
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(),
}));

vi.mock("@/components/viewer/walkthrough-viewer", () => ({
  WalkthroughViewer: vi.fn(() => null),
}));

const createSupabaseAdminClientMock = vi.mocked(createSupabaseAdminClient);
const notFoundMock = vi.mocked(notFound);

describe("public shared walkthrough page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Fresh counter per test so the module-level store can't bleed across
    // cases (or other files sharing the UNKNOWN_IP_BUCKET) and trip the cap.
    resetRateLimitStore();
  });

  it("loads readonly data through the token-bound public share RPC", async () => {
    const rpc = vi.fn(async () => ({
      data: [
        {
          link_created_at: "2026-05-30T00:00:00Z",
          link_expires_at: null,
          walkthrough: {
            id: "walk-1",
            name: "Shared walkthrough",
            address: null,
            status: "review",
            updated_at: "2026-05-30T00:00:00Z",
            owner_id: "owner-1",
          },
          floors: [],
          nodes: [],
          media_assets: [
            {
              id: "media-1",
              kind: "photo",
              node_id: null,
              captured_at_ms: 0,
              storage_path: "owner-1/walkthroughs/walk-1/global-media/media-1.jpg",
            },
          ],
          notes: [],
          audio_recordings: [],
          transcripts: [],
          action_items: [],
        },
      ],
      error: null,
    }));
    const from = vi.fn();
    createSupabaseAdminClientMock.mockReturnValueOnce({
      rpc,
      from,
      storage: { from: vi.fn() },
    } as never);

    const element = await SharedWalkthroughPage({
      params: Promise.resolve({ token: "valid-share-token" }),
    });

    expect(rpc).toHaveBeenCalledWith("get_public_share_walkthrough", {
      p_token: "valid-share-token",
    });
    expect(from).not.toHaveBeenCalled();
    expect(notFoundMock).not.toHaveBeenCalled();
    expect(element.props).toMatchObject({
      mode: "readonly",
      shareCreatedAt: "2026-05-30T00:00:00Z",
      shareExpiresAt: null,
      initialData: {
        id: "walk-1",
        floors: [],
        nodes: [],
        mediaAssets: [
          expect.objectContaining({
            signedUrl:
              "/api/shared/valid-share-token/asset?path=owner-1%2Fwalkthroughs%2Fwalk-1%2Fglobal-media%2Fmedia-1.jpg",
          }),
        ],
      },
    });
  });

  it("404s when the token-bound RPC returns no walkthrough", async () => {
    createSupabaseAdminClientMock.mockReturnValueOnce({
      rpc: vi.fn(async () => ({ data: [], error: null })),
      from: vi.fn(),
      storage: { from: vi.fn() },
    } as never);

    await expect(
      SharedWalkthroughPage({
        params: Promise.resolve({ token: "missing-token" }),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it("still renders after the share-asset egress bucket is exhausted (separate buckets)", async () => {
    // The bug this guards: the render used to draw from the SAME bucket as the
    // per-asset image/PDF egress. Exhaust the `share-asset` token+IP buckets
    // (what a normal cold load's asset fan-out consumes) and confirm the page
    // render is unaffected — it must ride its own `share-page` policy.
    const cap = RATE_LIMIT_POLICIES["share-asset"].limit;
    for (let i = 0; i <= cap; i += 1) {
      await limit("share-asset", "valid-share-token", "token");
      await limit("share-asset", "ip:unknown", "ip");
    }

    createSupabaseAdminClientMock.mockReturnValueOnce(
      bundleClient(),
    );

    const element = await SharedWalkthroughPage({
      params: Promise.resolve({ token: "valid-share-token" }),
    });

    expect(notFoundMock).not.toHaveBeenCalled();
    expect(element.props).toMatchObject({ mode: "readonly" });
  });

  it("rate-limits the render itself under the share-page cap (loop protection)", async () => {
    // A scripted loop of the render must still be blocked. After `share-page`
    // hits for one token are exhausted, the next render short-circuits to the
    // rate-limited notice WITHOUT calling the service-role RPC.
    const cap = RATE_LIMIT_POLICIES["share-page"].limit;
    for (let i = 0; i < cap; i += 1) {
      await limit("share-page", "looped-token", "token");
    }

    const rpc = vi.fn(async () => ({ data: bundleData(), error: null }));
    createSupabaseAdminClientMock.mockReturnValue({
      rpc,
      from: vi.fn(),
      storage: { from: vi.fn() },
    } as never);

    const element = await SharedWalkthroughPage({
      params: Promise.resolve({ token: "looped-token" }),
    });

    // Rendered the "too many requests" notice, not the viewer, and never hit
    // the database.
    expect(rpc).not.toHaveBeenCalled();
    expect(element.props).not.toMatchObject({ mode: "readonly" });
    expect(notFoundMock).not.toHaveBeenCalled();
  });
});

function bundleData() {
  return [
    {
      link_created_at: "2026-05-30T00:00:00Z",
      link_expires_at: null,
      walkthrough: {
        id: "walk-1",
        name: "Shared walkthrough",
        address: null,
        status: "review",
        updated_at: "2026-05-30T00:00:00Z",
        owner_id: "owner-1",
      },
      floors: [],
      nodes: [],
      media_assets: [],
      notes: [],
      audio_recordings: [],
      transcripts: [],
      action_items: [],
    },
  ];
}

function bundleClient() {
  return {
    rpc: vi.fn(async () => ({ data: bundleData(), error: null })),
    from: vi.fn(),
    storage: { from: vi.fn() },
  } as never;
}
