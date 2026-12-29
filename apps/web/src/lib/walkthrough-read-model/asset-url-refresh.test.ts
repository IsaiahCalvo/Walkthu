import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_ASSET_URL_REFRESH_PATHS,
  parseAssetUrlRefreshBody,
  refreshWalkthroughAssetUrls,
} from "./asset-url-refresh";

describe("walkthrough asset URL refresh", () => {
  afterEach(() => vi.unstubAllEnvs());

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

  it("refreshes only storage paths visible through the walkthrough read policy", async () => {
    const { supabase, createSignedUrls, queries } = mockSupabase({
      floorAssetPaths: ["floors/plan.jpg"],
      mediaAssetPaths: ["media/photo.jpg"],
      nodeTypeIconPaths: ["icons/pin.svg"],
    });

    const result = await refreshWalkthroughAssetUrls({
      supabase: supabase as never,
      walkthroughId: "walkthrough-1",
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
      900,
    );
    expect(result.urls).toEqual([
      {
        storagePath: "floors/plan.jpg",
        signedUrl:
          "https://project.supabase.co/storage/v1/object/sign/walkthrough-assets/floors/plan.jpg?token=signed-900",
        signedUrlExpiresAt: expect.any(String),
      },
      {
        storagePath: "media/photo.jpg",
        signedUrl:
          "https://project.supabase.co/storage/v1/object/sign/walkthrough-assets/media/photo.jpg?token=signed-900",
        signedUrlExpiresAt: expect.any(String),
      },
      {
        storagePath: "icons/pin.svg",
        signedUrl:
          "https://project.supabase.co/storage/v1/object/sign/walkthrough-assets/icons/pin.svg?token=signed-900",
        signedUrlExpiresAt: expect.any(String),
      },
      {
        storagePath: "media/not-owned.jpg",
        signedUrl: null,
        signedUrlExpiresAt: null,
      },
    ]);
    for (const query of queries) {
      const eqCalls = query.eq.mock.calls as unknown as Array<[string, unknown]>;
      expect(eqCalls.some(([column]) => column === "owner_id")).toBe(false);
    }
  });

  it("asks about a long list of photos in parts, so the web address stays short (KAL-1048)", async () => {
    const photos = Array.from({ length: 95 }, (_, index) => `media/${index}.jpg`);
    const { supabase, queries } = mockSupabase({ floorAssetPaths: [], mediaAssetPaths: photos, nodeTypeIconPaths: [] });
    const { urls } = await refreshWalkthroughAssetUrls({
      supabase: supabase as never,
      walkthroughId: "walkthrough-1",
      storagePaths: photos,
    });
    expect(urls.every(({ signedUrl }) => signedUrl)).toBe(true);
    const asked = queries.flatMap((query) => query.in.mock.calls.map(([, paths]) => paths.length));
    expect(Math.max(...asked)).toBeLessThanOrEqual(30);
  });

  it("refreshes PDFs through the short-lived same-origin signing lane", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    const { supabase, createSignedUrls } = mockSupabase({
      floorAssetPaths: ["floors/plan.pdf"],
      mediaAssetPaths: [],
      nodeTypeIconPaths: [],
    });

    const result = await refreshWalkthroughAssetUrls({
      supabase: supabase as never,
      walkthroughId: "walkthrough-1",
      storagePaths: ["floors/plan.pdf"],
    });

    expect(createSignedUrls).toHaveBeenCalledWith(["floors/plan.pdf"], 300);
    expect(result.urls).toEqual([
      {
        storagePath: "floors/plan.pdf",
        signedUrl:
          "/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=signed-300",
        signedUrlExpiresAt: expect.any(String),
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
  const createSignedUrls = vi.fn(async (paths: string[], expiresIn: number) => ({
    data: paths.map((path) => ({
      error: null,
      path,
      signedUrl:
        `https://project.supabase.co/storage/v1/object/sign/` +
        `walkthrough-assets/${path}?token=signed-${expiresIn}`,
    })),
    error: null,
  }));
  const storageBucket = { createSignedUrls };

  const queries: ReturnType<typeof queryBuilderForRows>[] = [];
  const supabase = {
    from: vi.fn((table: string) => {
      const query = queryBuilderForRows(rowsForTable(table, {
        floorAssetPaths,
        mediaAssetPaths,
        nodeTypeIconPaths,
      }));
      queries.push(query);
      return query;
    }),
    storage: {
      from: vi.fn(() => storageBucket),
    },
  };

  return { supabase, createSignedUrls, queries };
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
      id: `asset-${storagePath}`,
      kind: "floor_plan",
      storage_path: storagePath,
      format: storagePath.endsWith(".pdf") ? "pdf" : "jpg",
      original_filename: storagePath,
      width: null,
      height: null,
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
