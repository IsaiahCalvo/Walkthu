import { describe, expect, it, vi, beforeEach } from "vitest";
import { notFound } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import SharedWalkthroughPage from "./page";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("@/components/viewer/walkthrough-viewer", () => ({
  WalkthroughViewer: vi.fn(() => null),
}));

const createClientMock = vi.mocked(createClient);
const notFoundMock = vi.mocked(notFound);

describe("public shared walkthrough page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
          media_assets: [],
          notes: [],
          audio_recordings: [],
          transcripts: [],
          action_items: [],
        },
      ],
      error: null,
    }));
    const from = vi.fn();
    createClientMock.mockResolvedValueOnce({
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
      },
    });
  });

  it("404s when the token-bound RPC returns no walkthrough", async () => {
    createClientMock.mockResolvedValueOnce({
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
});
