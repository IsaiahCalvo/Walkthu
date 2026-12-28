import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveR2ProxyReadUrl } from "@/lib/r2/r2-reads";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { findPublicShareFile } from "@/lib/walkthrough-read-model/public-share-files";
import { GET, HEAD } from "./route";

// These links have no password unless a test says so; the check itself is
// share-link-password-server.test.ts.
const openShareLink = vi.hoisted(() => vi.fn(async () => ({ status: "ok" as string })));
vi.mock("@/lib/share-link-password-server", () => ({ openShareLink }));

vi.mock("@/lib/r2/r2-reads", () => ({
  resolveR2ProxyReadUrl: vi.fn(async () => null),
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(),
}));

// Which files a link hands out is public-share-files.test.ts.
vi.mock("@/lib/walkthrough-read-model/public-share-files", () => ({
  findPublicShareFile: vi.fn(async () => null),
}));

const findPublicShareFileMock = vi.mocked(findPublicShareFile);
const resolveR2ProxyReadUrlMock = vi.mocked(resolveR2ProxyReadUrl);
const createSupabaseAdminClientMock = vi.mocked(createSupabaseAdminClient);
const STORAGE_PATH =
  "owner-1/walkthroughs/walk-1/global-media/media-1.jpg";

describe("public shared asset proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    shareHolds(STORAGE_PATH);
    resolveR2ProxyReadUrlMock.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("streams a signed asset only after the link is found to hand out its path", async () => {
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: "https://storage.example/signed" },
      error: null,
    }));
    createSupabaseAdminClientMock.mockReturnValue({
      storage: { from: vi.fn(() => ({ createSignedUrl })) },
    } as never);
    const fetchMock = vi.fn(async () =>
      new Response("image-bytes", {
        headers: {
          "Content-Length": "11",
          "Content-Type": "text/html",
          ETag: '"asset-etag"',
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(
      new Request(
        `http://localhost:3000/api/shared/token-1/asset?path=${encodeURIComponent(STORAGE_PATH)}`,
      ),
      { params: Promise.resolve({ token: "token-1" }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("Content-Disposition")).toMatch(/^inline;/);
    expect(response.headers.get("Content-Length")).toBe("11");
    expect(response.headers.get("ETag")).toBe('"asset-etag"');
    await expect(response.text()).resolves.toBe("image-bytes");
    expect(createSignedUrl).toHaveBeenCalledWith(STORAGE_PATH, 120);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://storage.example/signed",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
  });

  it("gives no file of a link whose password was not typed", async () => {
    mockStorageSigning(STORAGE_PATH, "media-1.jpg");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const status of ["password", "unknown"]) {
      openShareLink.mockResolvedValueOnce({ status });
      const response = await GET(assetRequest(undefined, STORAGE_PATH), shareContext());
      expect(response.status).toBe(404);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("streams an authorized PDF whose storage path contains spaces", async () => {
    const storagePath =
      "owner-1/walkthroughs/walk-1/floors/Package 2 - Rev 4 -- IC.pdf";
    mockStorageSigning(storagePath, "Package 2 - Rev 4 -- IC.pdf");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("pdf-bytes")));

    const response = await GET(
      assetRequest(undefined, storagePath),
      shareContext(),
    );

    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe("pdf-bytes");
  });

  it("provides an ASCII fallback and RFC 5987 filename for Unicode floor names", async () => {
    const storagePath = "owner-1/walkthroughs/walk-1/floors/plan.pdf";
    mockStorageSigning(storagePath, "設計図📐.pdf");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("pdf-bytes")));

    const response = await GET(
      assetRequest(undefined, storagePath),
      shareContext(),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toBe(
      "inline; filename=\"____.pdf\"; filename*=UTF-8''%E8%A8%AD%E8%A8%88%E5%9B%B3%F0%9F%93%90.pdf",
    );
  });

  it("strips controls and safely encodes quotes and backslashes in floor names", async () => {
    const storagePath = "owner-1/walkthroughs/walk-1/floors/plan.pdf";
    const originalFilename =
      "safe\r\n\v\u0000\u001f\u007f\u0085\"quo\\te.pdf";
    mockStorageSigning(storagePath, originalFilename);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("pdf-bytes")));

    const response = await GET(
      assetRequest(undefined, storagePath),
      shareContext(),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toBe(
      "inline; filename=\"safe_quo_te.pdf\"; filename*=UTF-8''safe%22quo%5Cte.pdf",
    );
  });

  it("uses a stable fallback when controls consume the entire floor name", async () => {
    const storagePath = "owner-1/walkthroughs/walk-1/floors/plan.pdf";
    mockStorageSigning(storagePath, "\u0000\r\n\v\u007f\u0085");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("pdf-bytes")));

    const response = await GET(
      assetRequest(undefined, storagePath),
      shareContext(),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toBe(
      "inline; filename=\"asset\"; filename*=UTF-8''asset",
    );
  });

  it("normalizes malformed Unicode instead of throwing while building headers", async () => {
    const storagePath = "owner-1/walkthroughs/walk-1/floors/plan.pdf";
    mockStorageSigning(storagePath, "plan-\ud800.pdf");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("pdf-bytes")));

    const response = await GET(
      assetRequest(undefined, storagePath),
      shareContext(),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toBe(
      "inline; filename=\"plan-_.pdf\"; filename*=UTF-8''plan-%EF%BF%BD.pdf",
    );
  });

  it("does not sign storage paths the link does not hand out", async () => {
    const createSignedUrl = vi.fn();
    createSupabaseAdminClientMock.mockReturnValue({
      storage: { from: vi.fn(() => ({ createSignedUrl })) },
    } as never);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(
      new Request(
        "http://localhost:3000/api/shared/token-1/asset?path=owner-1%2Fwalkthroughs%2Fwalk-1%2Ftranscripts%2Fsecret.txt",
      ),
      { params: Promise.resolve({ token: "token-1" }) },
    );

    expect(response.status).toBe(404);
    expect(createSignedUrl).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards a modified client's range request and preserves 206 metadata", async () => {
    mockStorageSigning();
    const fetchMock = vi.fn(async () =>
      new Response("part", {
        status: 206,
        headers: {
          "Content-Length": "4",
          "Content-Range": "bytes 4-7/11",
          "Content-Type": "image/jpeg",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const request = assetRequest({ Range: "bytes=4-7" });
    const response = await GET(request, shareContext());

    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe("bytes 4-7/11");
    await expect(response.text()).resolves.toBe("part");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://storage.example/signed",
      expect.objectContaining({
        method: "GET",
        headers: { Range: "bytes=4-7" },
      }),
    );
  });

  it("returns a safe 416 when Storage rejects a modified range", async () => {
    mockStorageSigning();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response("provider details", {
          status: 416,
          headers: {
            "Content-Length": "16",
            "Content-Range": "bytes */11",
            "Content-Type": "text/html",
            ETag: '"stale-entity"',
            "Last-Modified": "Mon, 13 Jul 2026 12:00:00 GMT",
          },
        }),
      ),
    );

    const response = await GET(
      assetRequest({ Range: "bytes=999-1000" }),
      shareContext(),
    );

    expect(response.status).toBe(416);
    expect(response.headers.get("Content-Range")).toBe("bytes */11");
    expect(response.headers.get("Content-Length")).toBe("0");
    expect(response.headers.get("Content-Type")).toBeNull();
    expect(response.headers.get("Content-Disposition")).toBeNull();
    expect(response.headers.get("ETag")).toBeNull();
    expect(response.headers.get("Last-Modified")).toBeNull();
    await expect(response.text()).resolves.toBe("");
  });

  it.each([
    { extension: "svg", upstreamType: "image/svg+xml" },
    { extension: "html", upstreamType: "text/html" },
    { extension: "bin", upstreamType: "application/octet-stream" },
  ])(
    "forces .$extension content to download instead of executing same-origin",
    async ({ extension, upstreamType }) => {
      const storagePath = `owner-1/walkthroughs/walk-1/global-media/payload.${extension}`;
      mockStorageSigning(storagePath);
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          new Response("<script>window.pwned=true</script>", {
            headers: { "Content-Type": upstreamType },
          }),
        ),
      );

      const response = await GET(
        assetRequest(undefined, storagePath),
        shareContext(),
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe(
        "application/octet-stream",
      );
      expect(response.headers.get("Content-Disposition")).toMatch(
        /^attachment;/,
      );
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    },
  );

  it("falls back to a one-byte GET when Storage does not support HEAD", async () => {
    mockStorageSigning();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 405 }))
      .mockResolvedValueOnce(
        new Response("x", {
          status: 206,
          headers: {
            "Content-Length": "1",
            "Content-Range": "bytes 0-0/11",
            "Content-Type": "image/jpeg",
          },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const response = await HEAD(assetRequest(), shareContext());

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Length")).toBe("11");
    expect(response.headers.get("Content-Range")).toBeNull();
    await expect(response.text()).resolves.toBe("");
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://storage.example/signed",
      expect.objectContaining({
        method: "GET",
        headers: { Range: "bytes=0-0" },
      }),
    );
  });

  it("serves shared photos and PDFs directly from R2 after the link is found to hand out the path", async () => {
    const createSignedUrl = vi.fn();
    createSupabaseAdminClientMock.mockReturnValue({
      storage: { from: vi.fn(() => ({ createSignedUrl })) },
    } as never);
    resolveR2ProxyReadUrlMock.mockResolvedValueOnce(
      "https://acct.r2.cloudflarestorage.com/b/walkthrough-assets/shared-photo.jpg?X-Amz-Signature=ok",
    );
    const fetchMock = vi.fn(async () =>
      new Response("r2-image-bytes", {
        status: 200,
        headers: {
          "Content-Length": "14",
          ETag: '"r2-etag"',
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(assetRequest(), shareContext());

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("ETag")).toBe('"r2-etag"');
    await expect(response.text()).resolves.toBe("r2-image-bytes");
    expect(resolveR2ProxyReadUrlMock).toHaveBeenCalledWith(STORAGE_PATH, 120);
    expect(createSignedUrl).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://acct.r2.cloudflarestorage.com/b/walkthrough-assets/shared-photo.jpg?X-Amz-Signature=ok",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
  });

  it("falls back to Supabase Storage when R2 returns 404 or throws on a shared asset", async () => {
    mockStorageSigning();
    resolveR2ProxyReadUrlMock.mockResolvedValueOnce(
      "https://acct.r2.cloudflarestorage.com/b/walkthrough-assets/missing.jpg?X-Amz-Signature=ok",
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("not found", { status: 404 }))
      .mockResolvedValueOnce(new Response("supabase-bytes", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const from404 = await GET(assetRequest(), shareContext());
    expect(from404.status).toBe(200);
    await expect(from404.text()).resolves.toBe("supabase-bytes");
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://storage.example/signed",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );

    fetchMock.mockClear();
    resolveR2ProxyReadUrlMock.mockResolvedValueOnce(
      "https://acct.r2.cloudflarestorage.com/b/walkthrough-assets/broken.jpg?X-Amz-Signature=ok",
    );
    fetchMock
      .mockRejectedValueOnce(new Error("r2 network error"))
      .mockResolvedValueOnce(
        new Response("supabase-after-err", { status: 200 }),
      );

    const fromErr = await GET(assetRequest(), shareContext());
    expect(fromErr.status).toBe(200);
    await expect(fromErr.text()).resolves.toBe("supabase-after-err");
  });

  it("never calls R2 for a path the link does not hand out", async () => {
    mockStorageSigning();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(
      assetRequest(
        undefined,
        "owner-1/walkthroughs/walk-1/transcripts/not-shared.txt",
      ),
      shareContext(),
    );

    expect(response.status).toBe(404);
    expect(resolveR2ProxyReadUrlMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

function mockStorageSigning(
  storagePath = STORAGE_PATH,
  originalFilename?: string,
) {
  shareHolds(storagePath, originalFilename);
  createSupabaseAdminClientMock.mockReturnValue({
    storage: {
      from: vi.fn(() => ({
        createSignedUrl: vi.fn(async () => ({
          data: { signedUrl: "https://storage.example/signed" },
          error: null,
        })),
      })),
    },
  } as never);
}

function assetRequest(headers?: HeadersInit, storagePath = STORAGE_PATH) {
  return new Request(
    `http://localhost:3000/api/shared/token-1/asset?path=${encodeURIComponent(storagePath)}`,
    { headers },
  );
}

function shareContext() {
  return { params: Promise.resolve({ token: "token-1" }) };
}

function shareHolds(held: string, filename?: string) {
  findPublicShareFileMock.mockImplementation(async (_admin, token, path) => {
    if (token !== "token-1" || path !== held) return null;
    return filename === undefined ? { of: "media", kind: "photo" } : { of: "plan", format: "pdf", filename };
  });
}
