import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/utils/supabase/server";
import { GET } from "./route";

vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));

const createClientMock = vi.mocked(createClient);

describe("walkthrough first-page preview route", () => {
  beforeEach(() => vi.clearAllMocks());

  it("serves the JPEG linked to the active first-floor source through RLS", async () => {
    const floorQuery = chain({ active_asset_id: "pdf-1" });
    const previewQuery = chain({ storage_path: "floors/first-page.jpg" });
    const download = vi.fn(async () => ({
      data: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], {
        type: "image/jpeg",
      }),
      error: null,
    }));
    createClientMock.mockResolvedValue({
      from: vi.fn((table: string) =>
        table === "floors" ? floorQuery : previewQuery,
      ),
      storage: { from: vi.fn(() => ({ download })) },
    } as never);

    const response = await GET(
      new Request(
        "http://localhost/api/walkthroughs/walk-1/first-page-preview",
      ),
      { params: Promise.resolve({ id: "walk-1" }) },
    );

    expect(floorQuery.eq).toHaveBeenCalledWith("walkthrough_id", "walk-1");
    expect(previewQuery.eq).toHaveBeenCalledWith("source_asset_id", "pdf-1");
    expect(previewQuery.eq).toHaveBeenCalledWith("kind", "raster");
    expect(previewQuery.eq).toHaveBeenCalledWith("format", "jpeg");
    expect(previewQuery.eq).toHaveBeenCalledWith(
      "original_filename",
      "first-page.jpg",
    );
    expect(download).toHaveBeenCalledWith("floors/first-page.jpg");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, max-age=30");
    expect(response.headers.get("vary")).toBeNull();
  });

  it("fails closed when no active RLS-visible floor exists", async () => {
    const floorQuery = chain(null);
    const previewQuery = chain(null);
    const download = vi.fn();
    createClientMock.mockResolvedValue({
      from: vi.fn((table: string) =>
        table === "floors" ? floorQuery : previewQuery,
      ),
      storage: { from: vi.fn(() => ({ download })) },
    } as never);

    const response = await GET(
      new Request(
        "http://localhost/api/walkthroughs/hidden/first-page-preview",
      ),
      { params: Promise.resolve({ id: "hidden" }) },
    );

    expect(response.status).toBe(404);
    expect(download).not.toHaveBeenCalled();
  });

  it("serves JPEG preview from Cloudflare R2 after Supabase RLS sign check", async () => {
    const floorQuery = chain({ active_asset_id: "pdf-1" });
    const previewQuery = chain({ storage_path: "floors/first-page.jpg" });
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: "https://supabase.test/signed/first-page.jpg" },
      error: null,
    }));
    const download = vi.fn();
    createClientMock.mockResolvedValue({
      from: vi.fn((table: string) =>
        table === "floors" ? floorQuery : previewQuery,
      ),
      storage: { from: vi.fn(() => ({ createSignedUrl, download })) },
    } as never);
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        }),
      );

    try {
      const response = await GET(
        new Request(
          "http://localhost/api/walkthroughs/walk-1/first-page-preview",
        ),
        { params: Promise.resolve({ id: "walk-1" }) },
      );

      expect(createSignedUrl).toHaveBeenCalledWith("floors/first-page.jpg", 300);
      expect(download).not.toHaveBeenCalled();
      expect(response.status).toBe(200);
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(
        new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

function chain(row: unknown) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    is: vi.fn(() => query),
    not: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({ data: row, error: null })),
  };
  return query;
}
