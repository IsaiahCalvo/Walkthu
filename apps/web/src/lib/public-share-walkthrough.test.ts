import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { resolvePublicShareWalkthrough } from "./public-share-walkthrough";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(),
}));

const createSupabaseAdminClientMock = vi.mocked(createSupabaseAdminClient);

describe("public share walkthrough resolver", () => {
  beforeEach(() => vi.clearAllMocks());

  it("loads readonly data only through the token-bound RPC", async () => {
    const rpc = vi.fn(async () => ({
      data: [publicShareRow()],
      error: null,
    }));
    const from = vi.fn();
    createSupabaseAdminClientMock.mockReturnValueOnce({
      rpc,
      from,
      storage: { from: vi.fn() },
    } as never);

    const result = await resolvePublicShareWalkthrough("valid-share-token");

    expect(rpc).toHaveBeenCalledWith("get_public_share_walkthrough", {
      p_token: "valid-share-token",
    });
    expect(from).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      linkMeta: { createdAt: "2026-05-30T00:00:00Z", expiresAt: null },
      details: {
        id: "walk-1",
        mediaAssets: [
          expect.objectContaining({
            signedUrl:
              "/api/shared/valid-share-token/asset?path=owner-1%2Fwalkthroughs%2Fwalk-1%2Fglobal-media%2Fmedia-1.jpg",
          }),
        ],
      },
    });
  });

  it("returns null when the token-bound RPC has no walkthrough", async () => {
    createSupabaseAdminClientMock.mockReturnValueOnce({
      rpc: vi.fn(async () => ({ data: [], error: null })),
      from: vi.fn(),
      storage: { from: vi.fn() },
    } as never);

    await expect(resolvePublicShareWalkthrough("missing-token")).resolves.toBeNull();
  });
});

function publicShareRow() {
  return {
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
        storage_path:
          "owner-1/walkthroughs/walk-1/global-media/media-1.jpg",
      },
    ],
    notes: [],
    audio_recordings: [],
    transcripts: [],
    action_items: [],
  };
}
