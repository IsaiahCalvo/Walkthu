import { describe, expect, it, vi, beforeEach } from "vitest";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { GET } from "./route";

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(),
}));

const createSupabaseAdminClientMock = vi.mocked(createSupabaseAdminClient);

describe("public shared asset proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("downloads an asset only after the share token RPC returns the storage path", async () => {
    const download = vi.fn(async () => ({
      data: new Blob(["image-bytes"], { type: "image/jpeg" }),
      error: null,
    }));
    createSupabaseAdminClientMock.mockReturnValue({
      rpc: vi.fn(async () => ({ data: shareBundle(), error: null })),
      storage: { from: vi.fn(() => ({ download })) },
    } as never);

    const response = await GET(
      new Request(
        "http://localhost:3000/api/shared/token-1/asset?path=owner-1%2Fwalkthroughs%2Fwalk-1%2Fglobal-media%2Fmedia-1.jpg",
      ),
      { params: Promise.resolve({ token: "token-1" }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    await expect(response.text()).resolves.toBe("image-bytes");
    expect(download).toHaveBeenCalledWith(
      "owner-1/walkthroughs/walk-1/global-media/media-1.jpg",
    );
  });

  it("does not download storage paths outside the share bundle", async () => {
    const download = vi.fn();
    createSupabaseAdminClientMock.mockReturnValue({
      rpc: vi.fn(async () => ({ data: shareBundle(), error: null })),
      storage: { from: vi.fn(() => ({ download })) },
    } as never);

    const response = await GET(
      new Request(
        "http://localhost:3000/api/shared/token-1/asset?path=owner-1%2Fwalkthroughs%2Fwalk-1%2Ftranscripts%2Fsecret.txt",
      ),
      { params: Promise.resolve({ token: "token-1" }) },
    );

    expect(response.status).toBe(404);
    expect(download).not.toHaveBeenCalled();
  });

  it("allows token-bound storage filenames containing spaces", async () => {
    const storagePath =
      "owner-1/walkthroughs/walk-1/source/version-1/Main Floor Plan.pdf";
    const download = vi.fn(async () => ({
      data: new Blob(["pdf-bytes"], { type: "application/pdf" }),
      error: null,
    }));
    createSupabaseAdminClientMock.mockReturnValue({
      rpc: vi.fn(async () => ({
        data: shareBundle({
          floors: [
            {
              id: "floor-1",
              floor_assets: [
                {
                  id: "asset-1",
                  storage_path: storagePath,
                  original_filename: "Main Floor Plan.pdf",
                  format: "pdf",
                },
              ],
            },
          ],
        }),
        error: null,
      })),
      storage: { from: vi.fn(() => ({ download })) },
    } as never);

    const response = await GET(
      new Request(
        `http://localhost:3000/api/shared/token-1/asset?path=${encodeURIComponent(storagePath)}`,
      ),
      { params: Promise.resolve({ token: "token-1" }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(download).toHaveBeenCalledWith(storagePath);
  });
});

function shareBundle(overrides: Record<string, unknown> = {}) {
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
          storage_path: "owner-1/walkthroughs/walk-1/global-media/media-1.jpg",
        },
      ],
      notes: [],
      audio_recordings: [],
      transcripts: [],
      action_items: [],
      ...overrides,
    },
  ];
}
