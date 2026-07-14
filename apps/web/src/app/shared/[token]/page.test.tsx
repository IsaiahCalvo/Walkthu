import { describe, expect, it, vi, beforeEach } from "vitest";
import { notFound } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import SharedWalkthroughPage from "./page";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(),
}));

vi.mock("@/components/viewer/public-share-viewer", () => ({
  PublicShareViewer: vi.fn(() => null),
}));

const createSupabaseAdminClientMock = vi.mocked(createSupabaseAdminClient);
const notFoundMock = vi.mocked(notFound);

describe("public shared walkthrough page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads readonly data through the token-bound public share RPC", async () => {
    const rpc = vi.fn(async (name: string) => {
      if (name === "get_public_imported_pdf_annotation_edits") {
        return {
          data: [
            {
              asset_id: "asset-1",
              source_asset_id: "asset-1",
              page_index: 0,
              source_annotation_id: "ink-1",
              left_pct: 0.1,
              top_pct: 0.2,
              width_pct: 0.3,
              height_pct: 0.2,
              rotation_deg: 0,
              hidden: false,
              revision: 1,
              updated_at: "2026-07-14T12:00:00.000Z",
            },
          ],
          error: null,
        };
      }
      return {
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
      };
    });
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
    expect(rpc).toHaveBeenCalledWith(
      "get_public_imported_pdf_annotation_edits",
      { p_token: "valid-share-token" },
    );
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
        importedPdfAnnotationEditsByAssetPage: {
          "asset-1:0": [expect.objectContaining({ sourceId: "ink-1" })],
        },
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
});
