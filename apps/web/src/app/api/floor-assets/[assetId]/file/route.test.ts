import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/lib/auth";
import { openFloorFile } from "@/lib/r2/open-floor-file";
import { resolveR2ProxyReadUrl } from "@/lib/r2/r2-reads";
import { createClient } from "@/utils/supabase/server";
import { GET, HEAD } from "./route";

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/lib/r2/open-floor-file", () => ({
  openFloorFile: vi.fn(async () => null),
}));

vi.mock("@/lib/r2/r2-reads", () => ({
  resolveR2ProxyReadUrl: vi.fn(async () => null),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(),
}));

const getCurrentUserMock = vi.mocked(getCurrentUser);
const resolveR2ProxyReadUrlMock = vi.mocked(resolveR2ProxyReadUrl);
const createClientMock = vi.mocked(createClient);

describe("floor asset PDF file route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveR2ProxyReadUrlMock.mockResolvedValue(null);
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

  // KAL-1005: a long dash or an emoji in the name made the plan answer 500, so
  // PDF, Print and PowerPoint all failed.
  it.each([
    ["Oak Street \u2013 Level 1.pdf", "Oak%20Street%20%E2%80%93%20Level%201.pdf"],
    ["B\u00e2timent \u{1F3EB}.pdf", "B%C3%A2timent%20%F0%9F%8F%AB.pdf"],
    ["two\nlines.pdf", "twolines.pdf"],
  ])("sends a plan named %s", async (originalFilename, encoded) => {
    vi.mocked(openFloorFile).mockResolvedValueOnce({
      url: "https://r2.local/copy.pdf", storagePath: "assets/floor.pdf", originalFilename, format: "pdf",
    });
    const response = await GET(new Request("http://localhost/api/floor-assets/asset-1/file"), {
      params: Promise.resolve({ assetId: "asset-1" }),
    });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-disposition")).toContain(`filename*=UTF-8''${encoded}`);
  });

  it("serves a plan that is a photo as the picture it is", async () => {
    vi.mocked(openFloorFile).mockResolvedValueOnce({
      url: "https://r2.local/copy.jpg", storagePath: "assets/floor.jpg", originalFilename: "floor.jpg", format: "jpeg",
    });
    const response = await GET(new Request("http://localhost/api/floor-assets/asset-1/file"), {
      params: Promise.resolve({ assetId: "asset-1" }),
    });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
  });

  it("streams the R2 copy for one database call", async () => {
    vi.mocked(openFloorFile).mockResolvedValueOnce({
      url: "https://r2.local/copy.pdf",
      storagePath: "assets/floor.pdf",
      originalFilename: "floor.pdf",
      format: "pdf",
    });
    const createSignedUrl = vi.fn();
    createClientMock.mockResolvedValue(
      makeSupabaseClient({ createSignedUrl, download: vi.fn() }) as never,
    );

    const response = await GET(
      new Request("http://localhost/api/floor-assets/asset-1/file", {
        headers: { Range: "bytes=0-4" },
      }),
      { params: Promise.resolve({ assetId: "asset-1" }) },
    );

    expect(fetch).toHaveBeenCalledWith("https://r2.local/copy.pdf", {
      method: "GET",
      headers: { Range: "bytes=0-4" },
      cache: "no-store",
    });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 0-4/100");
    expect(response.headers.get("content-disposition")).toContain('filename="floor.pdf"');
    expect(response.headers.get("cache-control")).toBe("private, max-age=300");
    expect(getCurrentUserMock).not.toHaveBeenCalled();
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("goes the old way when the R2 copy does not answer", async () => {
    vi.mocked(openFloorFile).mockResolvedValueOnce({
      url: "https://r2.local/copy.pdf",
      storagePath: "assets/floor.pdf",
      originalFilename: "floor.pdf",
      format: "pdf",
    });
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: "https://storage.local/signed.pdf" },
      error: null,
    }));
    createClientMock.mockResolvedValue(
      makeSupabaseClient({ createSignedUrl, download: vi.fn() }) as never,
    );
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 503 }));

    const response = await GET(
      new Request("http://localhost/api/floor-assets/asset-1/file"),
      { params: Promise.resolve({ assetId: "asset-1" }) },
    );

    expect(response.status).toBe(206);
    expect(getCurrentUserMock).toHaveBeenCalledTimes(1);
    expect(createSignedUrl).toHaveBeenCalledWith("assets/floor.pdf", 300);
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

  it("serves PDF bytes from R2 after the user Supabase access check passes", async () => {
    const download = vi.fn();
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: "https://storage.local/signed.pdf" },
      error: null,
    }));
    createClientMock.mockResolvedValue(
      makeSupabaseClient({ createSignedUrl, download }) as never,
    );
    resolveR2ProxyReadUrlMock.mockResolvedValueOnce(
      "https://acct.r2.cloudflarestorage.com/b/walkthrough-assets/assets/floor.pdf?X-Amz-Signature=r2",
    );
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response("r2-pdf-bytes", {
        status: 200,
        headers: {
          "content-length": "12",
          "content-type": "application/pdf",
        },
      }),
    );

    const response = await GET(
      new Request("http://localhost/api/floor-assets/asset-1/file"),
      { params: Promise.resolve({ assetId: "asset-1" }) },
    );

    expect(createSignedUrl).toHaveBeenCalledWith("assets/floor.pdf", 300);
    expect(resolveR2ProxyReadUrlMock).toHaveBeenCalledWith(
      "assets/floor.pdf",
      300,
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "https://acct.r2.cloudflarestorage.com/b/walkthrough-assets/assets/floor.pdf?X-Amz-Signature=r2",
      { method: "GET", headers: undefined, cache: "no-store" },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("server-timing")).toContain("r2-fetch;dur=");
    await expect(response.text()).resolves.toBe("r2-pdf-bytes");
  });

  it("falls back to Supabase Storage when R2 returns 404 or throws", async () => {
    const download = vi.fn();
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: "https://storage.local/signed.pdf" },
      error: null,
    }));
    createClientMock.mockResolvedValue(
      makeSupabaseClient({ createSignedUrl, download }) as never,
    );
    resolveR2ProxyReadUrlMock.mockResolvedValueOnce(
      "https://acct.r2.cloudflarestorage.com/b/walkthrough-assets/assets/floor.pdf?X-Amz-Signature=r2",
    );
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response("missing", { status: 404 }))
      .mockResolvedValueOnce(
        new Response("supabase-pdf-bytes", {
          status: 200,
          headers: { "content-length": "18" },
        }),
      );

    const from404 = await GET(
      new Request("http://localhost/api/floor-assets/asset-1/file"),
      { params: Promise.resolve({ assetId: "asset-1" }) },
    );
    expect(from404.status).toBe(200);
    await expect(from404.text()).resolves.toBe("supabase-pdf-bytes");
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      "https://storage.local/signed.pdf",
      { method: "GET", headers: undefined, cache: "no-store" },
    );

    vi.mocked(fetch).mockClear();
    resolveR2ProxyReadUrlMock.mockResolvedValueOnce(
      "https://acct.r2.cloudflarestorage.com/b/walkthrough-assets/assets/floor.pdf?X-Amz-Signature=r2",
    );
    vi.mocked(fetch)
      .mockRejectedValueOnce(new Error("r2 socket closed"))
      .mockResolvedValueOnce(
        new Response("supabase-after-err", { status: 200 }),
      );

    const fromErr = await GET(
      new Request("http://localhost/api/floor-assets/asset-1/file"),
      { params: Promise.resolve({ assetId: "asset-1" }) },
    );
    expect(fromErr.status).toBe(200);
    await expect(fromErr.text()).resolves.toBe("supabase-after-err");
  });

  it("never touches R2 when user Supabase signing fails", async () => {
    const download = vi.fn();
    const createSignedUrl = vi.fn(async () => ({
      data: null,
      error: { message: "rls denied" },
    }));
    createClientMock.mockResolvedValue(
      makeSupabaseClient({ createSignedUrl, download }) as never,
    );

    const response = await GET(
      new Request("http://localhost/api/floor-assets/asset-1/file"),
      { params: Promise.resolve({ assetId: "asset-1" }) },
    );

    expect(response.status).toBe(500);
    expect(resolveR2ProxyReadUrlMock).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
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
