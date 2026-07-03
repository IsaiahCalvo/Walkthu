import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { RATE_LIMIT_POLICIES, resetRateLimitStore } from "@/lib/rate-limit";
import { GET } from "./route";

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(),
}));

const createSupabaseAdminClientMock = vi.mocked(createSupabaseAdminClient);
const IN_BUNDLE_PATH = "owner-1/walkthroughs/walk-1/global-media/media-1.jpg";

describe("public shared asset proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Fresh per-IP/per-token counters each test so a prior case can't push us
    // over the share-asset cap and turn a happy-path assertion into a 429.
    resetRateLimitStore();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("serves an asset by streaming a signed URL only after the share token RPC returns the storage path", async () => {
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: "https://storage.example/signed" },
      error: null,
    }));
    createSupabaseAdminClientMock.mockReturnValue({
      rpc: vi.fn(async () => ({ data: shareBundle(), error: null })),
      storage: { from: vi.fn(() => ({ createSignedUrl })) },
    } as never);

    const fetchMock = vi.fn(async () =>
      new Response("image-bytes", {
        status: 200,
        headers: {
          "Content-Type": "image/jpeg",
          "Content-Length": "11",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(
      new Request(
        `http://localhost:3000/api/shared/token-1/asset?path=${encodeURIComponent(IN_BUNDLE_PATH)}`,
      ),
      { params: Promise.resolve({ token: "token-1" }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("Content-Length")).toBe("11");
    await expect(response.text()).resolves.toBe("image-bytes");
    expect(createSignedUrl).toHaveBeenCalledWith(IN_BUNDLE_PATH, 120);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://storage.example/signed",
      expect.anything(),
    );
  });

  it("does not serve storage paths outside the share bundle", async () => {
    const createSignedUrl = vi.fn();
    createSupabaseAdminClientMock.mockReturnValue({
      rpc: vi.fn(async () => ({ data: shareBundle(), error: null })),
      storage: { from: vi.fn(() => ({ createSignedUrl })) },
    } as never);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(
      new Request(
        "http://localhost:3000/api/shared/token-1/asset?path=owner-1%2Fwalkthroughs%2Fwalk-1%2Ftranscripts%2Fsecret.txt",
      ),
      { params: Promise.resolve({ token: "token-1" }) },
    );

    expect(response.status).toBe(404);
    expect(createSignedUrl).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 429 with Retry-After after the share-asset per-IP cap", async () => {
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: "https://storage.example/signed" },
      error: null,
    }));
    createSupabaseAdminClientMock.mockReturnValue({
      rpc: vi.fn(async () => ({ data: shareBundle(), error: null })),
      storage: { from: vi.fn(() => ({ createSignedUrl })) },
    } as never);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response("image-bytes", {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        }),
      ),
    );

    const makeRequest = () =>
      new Request(
        `http://localhost:3000/api/shared/token-1/asset?path=${encodeURIComponent(IN_BUNDLE_PATH)}`,
        { headers: { "x-real-ip": "203.0.113.7" } },
      );
    const ctx = { params: Promise.resolve({ token: "token-1" }) };

    let last: Response | null = null;
    // Drive one IP past the share-asset cap; the hit after the cap trips 429.
    // Read the cap from the policy so this stays correct if the number moves.
    const cap = RATE_LIMIT_POLICIES["share-asset"].limit;
    for (let i = 0; i < cap + 1; i += 1) {
      last = await GET(makeRequest(), ctx);
    }

    expect(last?.status).toBe(429);
    const retryAfter = last?.headers.get("Retry-After");
    expect(retryAfter).not.toBeNull();
    expect(Number(retryAfter)).toBeGreaterThan(0);
  });
});

function shareBundle() {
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
      media_assets: [
        {
          id: "media-1",
          kind: "photo",
          node_id: null,
          captured_at_ms: 0,
          storage_path: IN_BUNDLE_PATH,
        },
      ],
      notes: [],
      audio_recordings: [],
      transcripts: [],
      action_items: [],
    },
  ];
}
