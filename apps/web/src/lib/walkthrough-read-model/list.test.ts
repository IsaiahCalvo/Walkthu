import { createClient } from "@/utils/supabase/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_WALKTHROUGH_PAGE_SIZE,
  getWalkthroughs,
  getWalkthroughsPage,
  parseWalkthroughListSearchParams,
} from "./list";
import { createStorageUrlSigner, type StorageUrlSigner } from "./storage-urls";
import type { FloorAssetRecord } from "./types";

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("./storage-urls", () => ({
  createStorageUrlSigner: vi.fn(),
}));

describe("getWalkthroughs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps home summary RPC rows and signs thumbnail assets", async () => {
    const client = mockSupabaseClient([
      {
        id: "00000000-0000-4000-8000-000000000001",
        name: "Main house",
        address: "10 Main St",
        status: "review",
        updated_at: "2026-05-29T12:00:00Z",
        owner_id: "00000000-0000-4000-8000-000000000101",
        floors_count: "2",
        nodes_count: 4,
        notes_count: 3,
        photos_count: 5,
        audio_ms: "9000",
        file_format: "pdf",
        thumbnail_asset_id: "00000000-0000-4000-8000-000000000201",
        thumbnail_asset_kind: "source",
        thumbnail_asset_format: "pdf",
        thumbnail_asset_storage_path: "owner-1/walk-1/floor.pdf",
        thumbnail_asset_original_filename: "floor.pdf",
        thumbnail_asset_width: null,
        thumbnail_asset_height: null,
      },
      {
        id: "00000000-0000-4000-8000-000000000002",
        name: "Garage",
        address: null,
        status: "draft",
        updated_at: "2026-05-28T12:00:00Z",
        owner_id: "00000000-0000-4000-8000-000000000101",
        floors_count: null,
        nodes_count: null,
        notes_count: null,
        photos_count: null,
        audio_ms: null,
        file_format: null,
        thumbnail_asset_id: null,
        thumbnail_asset_kind: null,
        thumbnail_asset_format: null,
        thumbnail_asset_storage_path: null,
        thumbnail_asset_original_filename: null,
        thumbnail_asset_width: null,
        thumbnail_asset_height: null,
      },
    ]);
    const signedAssetUrl = mockStorageSigner(async (asset) =>
      asset.format === "pdf"
        ? `/api/floor-assets/${asset.id}/file`
        : `https://signed.test/${asset.storage_path}`,
    );

    const summaries = await getWalkthroughs();

    expect(client.rpc).toHaveBeenCalledWith("get_walkthrough_home_summary", {
      p_limit: DEFAULT_WALKTHROUGH_PAGE_SIZE + 1,
      p_before_updated_at: null,
      p_before_id: null,
    });
    expect(client.from).toHaveBeenCalledWith("floor_assets");
    expect(createStorageUrlSigner).toHaveBeenCalledWith(client);
    expect(signedAssetUrl).toHaveBeenCalledWith({
      id: "00000000-0000-4000-8000-000000000201",
      kind: "source",
      format: "pdf",
      storage_path: "owner-1/walk-1/floor.pdf",
      original_filename: "floor.pdf",
      width: null,
      height: null,
    });
    expect(summaries).toEqual([
      {
        id: "00000000-0000-4000-8000-000000000001",
        name: "Main house",
        address: "10 Main St",
        status: "review",
        updated_at: "2026-05-29T12:00:00Z",
        owner_id: "00000000-0000-4000-8000-000000000101",
        lock: null,
        thumbnail: {
          format: "pdf",
          signedUrl:
            "/api/floor-assets/00000000-0000-4000-8000-000000000201/file",
          originalFilename: "floor.pdf",
          width: null,
          height: null,
        },
        stats: {
          floors: 2,
          nodes: 4,
          notes: 3,
          photos: 5,
          audioMs: 9000,
          fileFormat: "pdf",
        },
      },
      {
        id: "00000000-0000-4000-8000-000000000002",
        name: "Garage",
        address: null,
        status: "draft",
        updated_at: "2026-05-28T12:00:00Z",
        owner_id: "00000000-0000-4000-8000-000000000101",
        lock: null,
        thumbnail: undefined,
        stats: {
          floors: 0,
          nodes: 0,
          notes: 0,
          photos: 0,
          audioMs: 0,
          fileFormat: null,
        },
      },
    ]);
  });

  it("uses a PDF's live raster child as its thumbnail without changing the file format", async () => {
    const sourceAssetId = "00000000-0000-4000-8000-000000000221";
    const rasterAssetId = "00000000-0000-4000-8000-000000000222";
    const rasterRows = [
      {
        id: rasterAssetId,
        source_asset_id: sourceAssetId,
        kind: "raster",
        format: "jpeg",
        storage_path: "owner-1/walk-21/raster/preview.jpg",
        original_filename: "first-page.jpg",
        width: 988,
        height: 1280,
      },
    ];
    const query = {
      select: vi.fn(),
      in: vi.fn(),
      eq: vi.fn(),
      is: vi.fn(),
    };
    query.select.mockReturnValue(query);
    query.in.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.is.mockResolvedValue({ data: rasterRows, error: null });
    const client = mockSupabaseClient([
      {
        id: "00000000-0000-4000-8000-000000000021",
        name: "PDF walkthrough",
        address: null,
        status: "synced",
        updated_at: "2026-07-15T12:00:00Z",
        owner_id: "00000000-0000-4000-8000-000000000101",
        floors_count: 1,
        nodes_count: 0,
        notes_count: 0,
        photos_count: 0,
        audio_ms: 0,
        file_format: "pdf",
        thumbnail_asset_id: sourceAssetId,
        thumbnail_asset_kind: "source",
        thumbnail_asset_format: "pdf",
        thumbnail_asset_storage_path: "owner-1/walk-21/floor.pdf",
        thumbnail_asset_original_filename: "floor.pdf",
        thumbnail_asset_width: null,
        thumbnail_asset_height: null,
      },
    ]);
    client.from.mockReturnValue(query);
    const signedAssetUrl = mockStorageSigner(async () => {
      throw new Error("The raster preview must not use a storage signed URL");
    });

    const summaries = await getWalkthroughs();

    expect(client.from).toHaveBeenCalledWith("floor_assets");
    expect(query.in).toHaveBeenCalledWith("source_asset_id", [sourceAssetId]);
    expect(query.eq).toHaveBeenCalledWith("kind", "raster");
    expect(query.eq).toHaveBeenCalledWith("format", "jpeg");
    expect(query.eq).toHaveBeenCalledWith(
      "original_filename",
      "first-page.jpg",
    );
    expect(query.is).toHaveBeenCalledWith("deleted_at", null);
    expect(signedAssetUrl).not.toHaveBeenCalled();
    expect(summaries[0]).toMatchObject({
      thumbnail: {
        format: "jpeg",
        signedUrl: `/api/floor-assets/${sourceAssetId}/preview`,
        originalFilename: "first-page.jpg",
        width: 988,
        height: 1280,
      },
      stats: { fileFormat: "pdf" },
    });
  });

  it("returns cursor page info and signs only the visible page rows", async () => {
    const client = mockSupabaseClient([
      {
        id: "00000000-0000-4000-8000-000000000011",
        name: "Newest",
        address: null,
        status: "synced",
        updated_at: "2026-05-29T12:00:00Z",
        owner_id: "00000000-0000-4000-8000-000000000101",
        floors_count: 1,
        nodes_count: 1,
        notes_count: 0,
        photos_count: 0,
        audio_ms: 0,
        file_format: "pdf",
        thumbnail_asset_id: "00000000-0000-4000-8000-000000000211",
        thumbnail_asset_kind: "source",
        thumbnail_asset_format: "pdf",
        thumbnail_asset_storage_path: "owner-1/walk-11/floor.pdf",
        thumbnail_asset_original_filename: "floor.pdf",
        thumbnail_asset_width: null,
        thumbnail_asset_height: null,
      },
      {
        id: "00000000-0000-4000-8000-000000000012",
        name: "Lookahead",
        address: null,
        status: "synced",
        updated_at: "2026-05-29T11:00:00Z",
        owner_id: "00000000-0000-4000-8000-000000000101",
        floors_count: 1,
        nodes_count: 1,
        notes_count: 0,
        photos_count: 0,
        audio_ms: 0,
        file_format: "pdf",
        thumbnail_asset_id: "00000000-0000-4000-8000-000000000212",
        thumbnail_asset_kind: "source",
        thumbnail_asset_format: "pdf",
        thumbnail_asset_storage_path: "owner-1/walk-12/floor.pdf",
        thumbnail_asset_original_filename: "floor.pdf",
        thumbnail_asset_width: null,
        thumbnail_asset_height: null,
      },
    ]);
    const signedAssetUrl = mockStorageSigner(
      async (asset) => `/api/floor-assets/${asset.id}/file`,
    );

    const page = await getWalkthroughsPage({ limit: 1 });

    expect(client.rpc).toHaveBeenCalledWith("get_walkthrough_home_summary", {
      p_limit: 2,
      p_before_updated_at: null,
      p_before_id: null,
    });
    expect(page.walkthroughs).toHaveLength(1);
    expect(page.walkthroughs[0]?.id).toBe(
      "00000000-0000-4000-8000-000000000011",
    );
    expect(page.pageInfo).toEqual({
      hasNextPage: true,
      nextCursor: {
        updatedAt: "2026-05-29T12:00:00Z",
        id: "00000000-0000-4000-8000-000000000011",
      },
    });
    expect(signedAssetUrl).toHaveBeenCalledTimes(1);
    expect(signedAssetUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "00000000-0000-4000-8000-000000000211",
      }),
    );
  });

  it("passes a stable updated_at/id cursor to the summary RPC", async () => {
    const client = mockSupabaseClient([]);
    mockStorageSigner(async () => null);

    await getWalkthroughsPage({
      limit: 10,
      cursor: {
        updatedAt: "2026-05-29T12:00:00.123456Z",
        id: "00000000-0000-4000-8000-000000000011",
      },
    });

    expect(client.rpc).toHaveBeenCalledWith("get_walkthrough_home_summary", {
      p_limit: 11,
      p_before_updated_at: "2026-05-29T12:00:00.123456Z",
      p_before_id: "00000000-0000-4000-8000-000000000011",
    });
  });

  it("says it failed, never an empty list, when the summary RPC fails (KAL-1018)", async () => {
    mockSupabaseClient(null, {
      code: "PGRST202",
      message: "Could not find the function",
      details: null,
      hint: null,
    });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    await expect(getWalkthroughs()).rejects.toThrow("Could not read documents.");

    expect(createStorageUrlSigner).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      "[getWalkthroughs:summary]",
      expect.objectContaining({
        code: "PGRST202",
        message: "Could not find the function",
      }),
    );

    consoleError.mockRestore();
  });

  it("attaches page 1 rotation from walkthroughs.page_order to the Home thumbnail", async () => {
    const walkId = "00000000-0000-4000-8000-000000000099";
    const floorId = "00000000-0000-4000-8000-000000000199";
    const assetId = "00000000-0000-4000-8000-000000000299";
    const client = mockSupabaseClient([
      {
        id: walkId,
        name: "Rotated Plan",
        address: null,
        status: "draft",
        updated_at: "2026-11-26T00:00:00Z",
        owner_id: "00000000-0000-4000-8000-000000000101",
        floors_count: 1,
        nodes_count: 0,
        notes_count: 0,
        photos_count: 0,
        audio_ms: 0,
        file_format: "pdf",
        thumbnail_asset_id: assetId,
        thumbnail_asset_kind: "source",
        thumbnail_asset_format: "pdf",
        thumbnail_asset_storage_path: "owner-1/walk-99/floor.pdf",
        thumbnail_asset_original_filename: "floor.pdf",
        thumbnail_asset_width: 1100,
        thumbnail_asset_height: 850,
      },
    ]);
    const walkthroughQuery = {
      select: vi.fn(),
      in: vi.fn(),
      eq: vi.fn(),
      is: vi.fn(),
    };
    walkthroughQuery.select.mockReturnValue(walkthroughQuery);
    walkthroughQuery.in.mockReturnValue(walkthroughQuery);
    walkthroughQuery.eq.mockReturnValue(walkthroughQuery);
    walkthroughQuery.is.mockResolvedValue({
      data: [
        {
          id: walkId,
          page_order: [
            { floorId, assetId, pageIndex: 0, rotation: 90 },
          ],
        },
      ],
      error: null,
    });
    const defaultFrom = client.from.getMockImplementation()!;
    client.from.mockImplementation((table: string) =>
      table === "walkthroughs" ? walkthroughQuery : defaultFrom(table),
    );
    mockStorageSigner(async (asset) => `/api/floor-assets/${asset.id}/file`);

    const summaries = await getWalkthroughs();
    expect(summaries[0]?.thumbnail?.rotation).toBe(90);
    // Delete, the created date and the turn share one read of walkthroughs.
    expect(client.from.mock.calls.filter(([table]) => table === "walkthroughs")).toHaveLength(1);
  });

  it("parses home list pagination search params", () => {
    expect(parseWalkthroughListSearchParams(new URLSearchParams(""))).toEqual({
      ok: true,
      options: { limit: DEFAULT_WALKTHROUGH_PAGE_SIZE, cursor: null },
    });

    expect(
      parseWalkthroughListSearchParams(
        new URLSearchParams(
          "limit=25&beforeUpdatedAt=2026-05-29T12%3A00%3A00.123456Z&beforeId=00000000-0000-4000-8000-000000000011",
        ),
      ),
    ).toEqual({
      ok: true,
      options: {
        limit: 25,
        cursor: {
          updatedAt: "2026-05-29T12:00:00.123456Z",
          id: "00000000-0000-4000-8000-000000000011",
        },
      },
    });

    expect(
      parseWalkthroughListSearchParams(new URLSearchParams("limit=0")),
    ).toEqual({ ok: false, status: 400, error: "Invalid limit" });
    expect(
      parseWalkthroughListSearchParams(
        new URLSearchParams("beforeUpdatedAt=2026-05-29T12%3A00%3A00Z"),
      ),
    ).toEqual({ ok: false, status: 400, error: "Incomplete cursor" });
    expect(
      parseWalkthroughListSearchParams(
        new URLSearchParams(
          "beforeUpdatedAt=2026-05-29T12%3A00%3A00Z&beforeId=not-a-uuid",
        ),
      ),
    ).toEqual({ ok: false, status: 400, error: "Invalid beforeId" });
  });
});

function mockSupabaseClient(data: unknown, error: unknown = null) {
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
  const client = {
    from: vi.fn((_table: string) => floorAssetQuery),
    rpc: vi.fn(async () => ({ data, error })),
    storage: {
      from: vi.fn(),
    },
  };

  vi.mocked(createClient).mockResolvedValue(
    client as unknown as Awaited<ReturnType<typeof createClient>>,
  );
  return client;
}

function mockStorageSigner(
  sign: (asset: FloorAssetRecord) => Promise<string | null>,
) {
  const signedAssetUrl = vi.fn(sign);
  const signer: StorageUrlSigner = {
    signedAssetUrl,
    signedAssetUrlWithExpiry: vi.fn(async (asset) => ({
      signedUrl: await signedAssetUrl(asset),
      signedUrlExpiresAt: null,
    })),
    signedMediaUrl: vi.fn(async () => null),
    signedMediaUrlWithExpiry: vi.fn(async () => ({
      signedUrl: null,
      signedUrlExpiresAt: null,
    })),
    signedMediaUrls: vi.fn(async () => new Map<string, string | null>()),
    signedMediaUrlsWithExpiry: vi.fn(async () => new Map()),
    attachNodeTypeIconUrls: vi.fn(async () => undefined),
  };

  vi.mocked(createStorageUrlSigner).mockReturnValue(signer);
  return signedAssetUrl;
}
