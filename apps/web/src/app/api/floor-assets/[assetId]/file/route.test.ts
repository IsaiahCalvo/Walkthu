import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { GET, HEAD } from "./route";

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(),
}));

const getCurrentUserMock = vi.mocked(getCurrentUser);
const createClientMock = vi.mocked(createClient);

describe("floor asset PDF file route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response("chunk", {
          status: 206,
          headers: {
            "content-length": "5",
            "content-range": "bytes 0-4/100",
            "content-type": "application/pdf",
          },
        }),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("streams storage bytes while preserving the browser range request", async () => {
    const download = vi.fn();
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: "https://storage.local/signed.pdf" },
      error: null,
    }));
    createClientMock.mockResolvedValue(
      makeSupabaseClient({ createSignedUrl, download }) as never,
    );
    const upstream = new Response("chunk", {
      status: 206,
      headers: {
        "content-length": "5",
        "content-range": "bytes 0-4/100",
        "content-type": "application/pdf",
      },
    });
    const arrayBufferSpy = vi.spyOn(upstream, "arrayBuffer");
    const blobSpy = vi.spyOn(upstream, "blob");
    const textSpy = vi.spyOn(upstream, "text");
    vi.mocked(fetch).mockResolvedValueOnce(upstream);

    const response = await GET(
      new Request("http://localhost/api/floor-assets/asset-1/file", {
        headers: { Range: "bytes=0-4" },
      }),
      { params: Promise.resolve({ assetId: "asset-1" }) },
    );

    expect(getCurrentUserMock).toHaveBeenCalledTimes(1);
    expect(createSignedUrl).toHaveBeenCalledWith("assets/floor.pdf", 300);
    expect(download).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith("https://storage.local/signed.pdf", {
      method: "GET",
      headers: { Range: "bytes=0-4" },
      cache: "no-store",
    });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-length")).toBe("5");
    expect(response.headers.get("content-range")).toBe("bytes 0-4/100");
    expect(response.headers.get("accept-ranges")).toBe("bytes");
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toContain(
      'filename="floor.pdf"',
    );
    expect(response.headers.get("cache-control")).toBe("private, max-age=300");
    expect(response.headers.get("vary")).toBe("Cookie");
    expect(response.headers.get("server-timing")).toContain(
      "storage-fetch;dur=",
    );
    expect(arrayBufferSpy).not.toHaveBeenCalled();
    expect(blobSpy).not.toHaveBeenCalled();
    expect(textSpy).not.toHaveBeenCalled();
    await expect(response.text()).resolves.toBe("chunk");
    expect(arrayBufferSpy).not.toHaveBeenCalled();
    expect(blobSpy).not.toHaveBeenCalled();
    expect(textSpy).not.toHaveBeenCalled();
  });

  it("preserves an unsatisfiable browser range response", async () => {
    const download = vi.fn();
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: "https://storage.local/signed.pdf" },
      error: null,
    }));
    createClientMock.mockResolvedValue(
      makeSupabaseClient({ createSignedUrl, download }) as never,
    );
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(null, {
        status: 416,
        headers: { "content-range": "bytes */100" },
      }),
    );

    const response = await GET(
      new Request("http://localhost/api/floor-assets/asset-1/file", {
        headers: { Range: "bytes=500-600" },
      }),
      { params: Promise.resolve({ assetId: "asset-1" }) },
    );

    expect(fetch).toHaveBeenCalledWith("https://storage.local/signed.pdf", {
      method: "GET",
      headers: { Range: "bytes=500-600" },
      cache: "no-store",
    });
    expect(response.status).toBe(416);
    expect(response.headers.get("content-range")).toBe("bytes */100");
    expect(response.headers.get("accept-ranges")).toBe("bytes");
    await expect(response.text()).resolves.toBe("");
  });

  it("uses a one-byte ranged fallback when storage rejects HEAD", async () => {
    const download = vi.fn();
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: "https://storage.local/signed.pdf" },
      error: null,
    }));
    createClientMock.mockResolvedValue(
      makeSupabaseClient({ createSignedUrl, download }) as never,
    );
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(null, { status: 405 }))
      .mockResolvedValueOnce(
        new Response("x", {
          status: 206,
          headers: {
            "content-length": "1",
            "content-range": "bytes 0-0/100",
            "content-type": "application/pdf",
          },
        }),
      );

    const response = await HEAD(
      new Request("http://localhost/api/floor-assets/asset-1/file"),
      { params: Promise.resolve({ assetId: "asset-1" }) },
    );

    expect(fetch).toHaveBeenNthCalledWith(1, "https://storage.local/signed.pdf", {
      method: "HEAD",
      headers: undefined,
      cache: "no-store",
    });
    expect(fetch).toHaveBeenNthCalledWith(2, "https://storage.local/signed.pdf", {
      method: "GET",
      headers: { Range: "bytes=0-0" },
      cache: "no-store",
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-length")).toBe("100");
    expect(response.headers.get("content-range")).toBeNull();
    expect(response.headers.get("accept-ranges")).toBe("bytes");
  });
});

function makeSupabaseClient({
  createSignedUrl,
  download,
}: {
  createSignedUrl: ReturnType<typeof vi.fn>;
  download: ReturnType<typeof vi.fn>;
}) {
  return {
    from: vi.fn((table: string) => {
      if (table !== "floor_assets") throw new Error(`Unexpected table ${table}`);
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        is: vi.fn(() => query),
        maybeSingle: vi.fn(async () => ({
          data: {
            id: "asset-1",
            format: "pdf",
            storage_path: "assets/floor.pdf",
            original_filename: "floor.pdf",
          },
          error: null,
        })),
      };
      return query;
    }),
    storage: {
      from: vi.fn(() => ({ createSignedUrl, download })),
    },
  };
}
