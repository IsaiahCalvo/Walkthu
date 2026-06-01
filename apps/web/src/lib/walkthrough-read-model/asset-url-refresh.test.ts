import { describe, expect, it, vi } from "vitest";
import {
  MAX_ASSET_URL_REFRESH_PATHS,
  parseAssetUrlRefreshBody,
  refreshWalkthroughAssetUrls,
} from "./asset-url-refresh";

describe("walkthrough asset URL refresh", () => {
  it("parses and deduplicates refresh request bodies", () => {
    expect(
      parseAssetUrlRefreshBody({
        storagePaths: ["media/photo.jpg", "media/photo.jpg", "icons/pin.svg"],
      }),
    ).toEqual({
      ok: true,
      storagePaths: ["media/photo.jpg", "icons/pin.svg"],
    });

    expect(parseAssetUrlRefreshBody(null)).toEqual({
      ok: false,
      status: 400,
      error: "Invalid request body",
    });
    expect(parseAssetUrlRefreshBody({ storagePaths: "media/photo.jpg" })).toEqual(
      {
        ok: false,
        status: 400,
        error: "Invalid storagePaths",
      },
    );
    expect(parseAssetUrlRefreshBody({ storagePaths: [""] })).toEqual({
      ok: false,
      status: 400,
      error: "Invalid storagePath",
    });
    expect(
      parseAssetUrlRefreshBody({
        storagePaths: Array.from(
          { length: MAX_ASSET_URL_REFRESH_PATHS + 1 },
          (_, index) => `media/${index}.jpg`,
        ),
      }),
    ).toEqual({
      ok: false,
      status: 400,
      error: "Too many storagePaths",
    });
  });

  it("refreshes only storage paths owned by the walkthrough/user", async () => {
    const { supabase, createSignedUrls } = mockSupabase({
      floorAssetPaths: ["floors/plan.jpg"],
      mediaAssetPaths: ["media/photo.jpg"],
      nodeTypeIconPaths: ["icons/pin.svg"],
    });

    const result = await refreshWalkthroughAssetUrls({
      supabase: supabase as never,
      walkthroughId: "walkthrough-1",
      ownerId: "user-1",
      storagePaths: [
        "floors/plan.jpg",
        "media/photo.jpg",
        "icons/pin.svg",
        "media/not-owned.jpg",
        "media/photo.jpg",
      ],
    });

    expect(createSignedUrls).toHaveBeenCalledWith(
      ["floors/plan.jpg", "media/photo.jpg", "icons/pin.svg"],
      86400,
    );
    expect(result.urls).toEqual([
      {
        storagePath: "floors/plan.jpg",
        signedUrl: "https://signed.test/floors/plan.jpg",
        signedUrlExpiresAt: expect.any(String),
      },
      {
        storagePath: "media/photo.jpg",
        signedUrl: "https://signed.test/media/photo.jpg",
        signedUrlExpiresAt: expect.any(String),
      },
      {
        storagePath: "icons/pin.svg",
        signedUrl: "https://signed.test/icons/pin.svg",
        signedUrlExpiresAt: expect.any(String),
      },
      {
        storagePath: "media/not-owned.jpg",
        signedUrl: null,
        signedUrlExpiresAt: null,
      },
    ]);
  });
});

function mockSupabase({
  floorAssetPaths,
  mediaAssetPaths,
  nodeTypeIconPaths,
}: {
  floorAssetPaths: string[];
  mediaAssetPaths: string[];
  nodeTypeIconPaths: string[];
}) {
  const createSignedUrls = vi.fn(async (paths: string[]) => ({
    data: paths.map((path) => ({
      error: null,
      path,
      signedUrl: `https://signed.test/${path}`,
    })),
    error: null,
  }));
  const storageBucket = { createSignedUrls };

  const supabase = {
    from: vi.fn((table: string) =>
      queryBuilderForRows(rowsForTable(table, {
        floorAssetPaths,
        mediaAssetPaths,
        nodeTypeIconPaths,
      })),
    ),
    storage: {
      from: vi.fn(() => storageBucket),
    },
  };

  return { supabase, createSignedUrls };
}

function queryBuilderForRows(rows: Record<string, string | null>[]) {
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    is: vi.fn(() => builder),
    or: vi.fn(() => builder),
    in: vi.fn(async (column: string, values: string[]) => ({
      data: rows.filter((row) => values.includes(row[column] ?? "")),
      error: null,
    })),
  };
  return builder;
}

function rowsForTable(
  table: string,
  {
    floorAssetPaths,
    mediaAssetPaths,
    nodeTypeIconPaths,
  }: {
    floorAssetPaths: string[];
    mediaAssetPaths: string[];
    nodeTypeIconPaths: string[];
  },
) {
  if (table === "floor_assets") {
    return floorAssetPaths.map((storagePath) => ({
      storage_path: storagePath,
    }));
  }
  if (table === "media_assets") {
    return mediaAssetPaths.map((storagePath) => ({
      storage_path: storagePath,
    }));
  }
  if (table === "node_types") {
    return nodeTypeIconPaths.map((storagePath) => ({
      icon_storage_path: storagePath,
    }));
  }
  return [];
}
