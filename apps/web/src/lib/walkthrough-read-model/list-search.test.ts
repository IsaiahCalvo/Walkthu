import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/utils/supabase/server";
import {
  DEFAULT_WALKTHROUGH_PAGE_SIZE,
  getWalkthroughsPage,
  parseWalkthroughListSearchParams,
} from "./list";
import { createStorageUrlSigner, type StorageUrlSigner } from "./storage-urls";

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("./storage-urls", () => ({
  createStorageUrlSigner: vi.fn(),
}));

function makeRpcRow(index: number, overrides: Record<string, unknown> = {}) {
  const iso = new Date(Date.UTC(2026, 10, 1, 12, 0, 0) - index * 60_000).toISOString();
  const suffix = String(index).padStart(12, "0");
  return {
    id: `00000000-0000-4000-8000-${suffix}`,
    name: `Walkthrough ${index}`,
    address: `${index} Main St`,
    status: "field-ready",
    updated_at: iso,
    owner_id: "00000000-0000-4000-8000-000000000101",
    floors_count: 1,
    nodes_count: 0,
    notes_count: 0,
    photos_count: 0,
    audio_ms: 0,
    file_format: null,
    thumbnail_asset_id: null,
    thumbnail_asset_kind: null,
    thumbnail_asset_format: null,
    thumbnail_asset_storage_path: null,
    thumbnail_asset_original_filename: null,
    thumbnail_asset_width: null,
    thumbnail_asset_height: null,
    ...overrides,
  };
}

describe("Walkthrough list server-side search (#592)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const signer: StorageUrlSigner = {
      signedAssetUrl: vi.fn(async () => null),
      signedAssetUrlWithExpiry: vi.fn(async () => ({
        signedUrl: null,
        signedUrlExpiresAt: null,
      })),
      signedMediaUrl: vi.fn(async () => null),
      signedMediaUrlWithExpiry: vi.fn(async () => ({
        signedUrl: null,
        signedUrlExpiresAt: null,
      })),
      signedMediaUrls: vi.fn(async () => new Map()),
      signedMediaUrlsWithExpiry: vi.fn(async () => new Map()),
      attachNodeTypeIconUrls: vi.fn(async () => undefined),
    };
    vi.mocked(createStorageUrlSigner).mockReturnValue(signer);
  });

  it("parses non-empty search queries while preserving existing cursor params", () => {
    expect(
      parseWalkthroughListSearchParams(new URLSearchParams("q=%20Older%20Walk%2051%20")),
    ).toEqual({
      ok: true,
      options: {
        limit: DEFAULT_WALKTHROUGH_PAGE_SIZE,
        cursor: null,
        query: "Older Walk 51",
      },
    });
  });

  it("searches across pages past the first 50 walkthroughs to find an older match", async () => {
    const allRows = Array.from({ length: 120 }, (_, i) =>
      i === 115
        ? makeRpcRow(i + 1, { name: "Older Target 116", address: "99 Basement Ave" })
        : makeRpcRow(i + 1),
    );

    const floorAssetQuery = {
      select: vi.fn(),
      in: vi.fn(),
      eq: vi.fn(),
      is: vi.fn(),
    };
    floorAssetQuery.select.mockReturnValue(floorAssetQuery);
    floorAssetQuery.in.mockReturnValue(floorAssetQuery);
    floorAssetQuery.eq.mockReturnValue(floorAssetQuery);
    floorAssetQuery.is.mockResolvedValue({ data: [], error: null });

    const rpc = vi.fn(
      async (
        _fn: string,
        params: {
          p_limit: number;
          p_before_updated_at: string | null;
          p_before_id: string | null;
        },
      ) => {
        const filtered =
          params.p_before_updated_at && params.p_before_id
            ? allRows.filter(
                (row) =>
                  row.updated_at < params.p_before_updated_at! ||
                  (row.updated_at === params.p_before_updated_at &&
                    row.id < params.p_before_id!),
              )
            : allRows;
        return { data: filtered.slice(0, params.p_limit), error: null };
      },
    );

    vi.mocked(createClient).mockResolvedValue({
      from: vi.fn(() => floorAssetQuery),
      rpc,
      storage: { from: vi.fn() },
    } as unknown as Awaited<ReturnType<typeof createClient>>);

    const page = await getWalkthroughsPage({
      query: "Older Target 116",
    });

    expect(page.walkthroughs.map((w) => w.name)).toEqual(["Older Target 116"]);
    expect(page.pageInfo).toEqual({ hasNextPage: false, nextCursor: null });
    expect(rpc.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
