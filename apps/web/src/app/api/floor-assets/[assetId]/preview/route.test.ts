import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/utils/supabase/server";
import { GET } from "./route";

vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));

const createClientMock = vi.mocked(createClient);

describe("floor asset first-page preview route", () => {
  beforeEach(() => vi.clearAllMocks());

  it("serves only the RLS-visible raster child without caching private bytes", async () => {
    const download = vi.fn(async () => ({
      data: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], {
        type: "image/jpeg",
      }),
      error: null,
    }));
    const { client, query } = makeClient({
      row: { id: "preview-1", storage_path: "floors/first-page.jpg" },
      download,
    });
    createClientMock.mockResolvedValue(client as never);

    const response = await GET(
      new Request("http://localhost/api/floor-assets/pdf-1/preview"),
      { params: Promise.resolve({ assetId: "pdf-1" }) },
    );

    expect(query.eq).toHaveBeenCalledWith("source_asset_id", "pdf-1");
    expect(query.eq).toHaveBeenCalledWith("kind", "raster");
    expect(query.eq).toHaveBeenCalledWith("format", "jpeg");
    expect(query.eq).toHaveBeenCalledWith(
      "original_filename",
      "first-page.jpg",
    );
    expect(download).toHaveBeenCalledWith("floors/first-page.jpg");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe("private, max-age=604800, immutable");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
    );
  });

  it("fails closed when RLS hides the source-linked raster", async () => {
    const download = vi.fn();
    const { client } = makeClient({ row: null, download });
    createClientMock.mockResolvedValue(client as never);

    const response = await GET(
      new Request("http://localhost/api/floor-assets/other-pdf/preview"),
      { params: Promise.resolve({ assetId: "other-pdf" }) },
    );

    expect(response.status).toBe(404);
    expect(download).not.toHaveBeenCalled();
  });
});

function makeClient({
  row,
  download,
}: {
  row: { id: string; storage_path: string } | null;
  download: ReturnType<typeof vi.fn>;
}) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    is: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({ data: row, error: null })),
  };
  return {
    query,
    client: {
      from: vi.fn(() => query),
      storage: { from: vi.fn(() => ({ download })) },
    },
  };
}
