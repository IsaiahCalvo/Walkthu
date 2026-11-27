import { describe, expect, it, vi } from "vitest";
import {
  attachNodeTypeIconUrls,
  createStorageUrlSigner,
  SIGNED_PDF_URL_TTL_SECONDS,
  signedStorageUrlExpiresAt,
} from "./storage-urls";
import type { FloorAssetRecord, NodeTypeRecord } from "./types";

type StorageClientForTest = NonNullable<
  Parameters<typeof createStorageUrlSigner>[0]
>;
type StorageBucketForTest = ReturnType<StorageClientForTest["storage"]["from"]>;
type CreateSignedUrlForTest = NonNullable<
  StorageBucketForTest["createSignedUrl"]
>;
type CreateSignedUrlsForTest = NonNullable<
  StorageBucketForTest["createSignedUrls"]
>;

const SIGNED_URL_TTL_SECONDS = 15 * 60;

describe("walkthrough read-model storage URLs", () => {
  it("calculates signed URL expiry timestamps from the signing TTL", () => {
    expect(signedStorageUrlExpiresAt(0, 60)).toBe("1970-01-01T00:01:00.000Z");
  });

  it("deduplicates duplicate media paths within the request", async () => {
    const createSignedUrls = vi.fn<CreateSignedUrlsForTest>(async (paths) => ({
      data: paths.map((path) => ({
        error: null,
        path,
        signedUrl: `https://signed.test/${path}`,
      })),
      error: null,
    }));
    const signer = createStorageUrlSigner(mockStorageClient({ createSignedUrls }));

    const [first, duplicate, signedUrls] = await Promise.all([
      signer.signedMediaUrl("media/photo.jpg"),
      signer.signedMediaUrl("media/photo.jpg"),
      signer.signedMediaUrls([
        "media/photo.jpg",
        "media/video.mp4",
        "media/video.mp4",
      ]),
    ]);

    expect(first).toBe("https://signed.test/media/photo.jpg");
    expect(duplicate).toBe("https://signed.test/media/photo.jpg");
    expect(signedUrls.get("media/photo.jpg")).toBe(
      "https://signed.test/media/photo.jpg",
    );
    expect(signedUrls.get("media/video.mp4")).toBe(
      "https://signed.test/media/video.mp4",
    );
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls).toHaveBeenCalledWith(
      ["media/photo.jpg", "media/video.mp4"],
      SIGNED_URL_TTL_SECONDS,
    );
  });

  it("uses bucket-level batch signing when available", async () => {
    const createSignedUrl = vi.fn<CreateSignedUrlForTest>(async () => ({
      data: { signedUrl: "https://signed.test/single" },
      error: null,
    }));
    const createSignedUrls = vi.fn<CreateSignedUrlsForTest>(async (paths) => ({
      data: paths.map((path) => ({
        error: null,
        path,
        signedUrl: `https://signed.test/batch/${path}`,
      })),
      error: null,
    }));
    const signer = createStorageUrlSigner(
      mockStorageClient({ createSignedUrl, createSignedUrls }),
    );

    const signedUrls = await signer.signedMediaUrls([
      "floors/asset-1.jpg",
      "media/video.mp4",
    ]);

    expect([...signedUrls.entries()]).toEqual([
      ["floors/asset-1.jpg", "https://signed.test/batch/floors/asset-1.jpg"],
      ["media/video.mp4", "https://signed.test/batch/media/video.mp4"],
    ]);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls).toHaveBeenCalledWith(
      ["floors/asset-1.jpg", "media/video.mp4"],
      SIGNED_URL_TTL_SECONDS,
    );
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("returns signed URL expiry metadata without changing legacy URL callers", async () => {
    const createSignedUrls = vi.fn<CreateSignedUrlsForTest>(async (paths) => ({
      data: paths.map((path) => ({
        error: null,
        path,
        signedUrl: `https://signed.test/${path}`,
      })),
      error: null,
    }));
    const signer = createStorageUrlSigner(mockStorageClient({ createSignedUrls }));

    const beforeExpiresAt = Date.now() + SIGNED_URL_TTL_SECONDS * 1000;
    const [signedWithExpiry, legacySignedUrl] = await Promise.all([
      signer.signedMediaUrlWithExpiry("media/photo.jpg"),
      signer.signedMediaUrl("media/photo.jpg"),
    ]);
    const afterExpiresAt = Date.now() + SIGNED_URL_TTL_SECONDS * 1000;

    expect(legacySignedUrl).toBe("https://signed.test/media/photo.jpg");
    expect(signedWithExpiry.signedUrl).toBe(
      "https://signed.test/media/photo.jpg",
    );
    expect(Date.parse(signedWithExpiry.signedUrlExpiresAt ?? "")).toBeGreaterThanOrEqual(
      beforeExpiresAt,
    );
    expect(Date.parse(signedWithExpiry.signedUrlExpiresAt ?? "")).toBeLessThanOrEqual(
      afterExpiresAt,
    );
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
  });

  it("falls back to single-path signing when batch signing is unavailable", async () => {
    const createSignedUrl = vi.fn<CreateSignedUrlForTest>(async (path) => ({
      data: { signedUrl: `https://signed.test/single/${path}` },
      error: null,
    }));
    const signer = createStorageUrlSigner(
      mockStorageClient({ createSignedUrl }),
    );

    const signedUrls = await signer.signedMediaUrls([
      "media/photo.jpg",
      "media/photo.jpg",
      "media/video.mp4",
    ]);

    expect([...signedUrls.entries()]).toEqual([
      ["media/photo.jpg", "https://signed.test/single/media/photo.jpg"],
      ["media/video.mp4", "https://signed.test/single/media/video.mp4"],
    ]);
    expect(createSignedUrl).toHaveBeenCalledTimes(2);
    expect(createSignedUrl).toHaveBeenNthCalledWith(
      1,
      "media/photo.jpg",
      SIGNED_URL_TTL_SECONDS,
    );
    expect(createSignedUrl).toHaveBeenNthCalledWith(
      2,
      "media/video.mp4",
      SIGNED_URL_TTL_SECONDS,
    );
  });

  it("falls back to single-path signing when batch signing fails as a whole", async () => {
    const createSignedUrls = vi.fn<CreateSignedUrlsForTest>(async () => ({
      data: null,
      error: "batch unavailable",
    }));
    const createSignedUrl = vi.fn<CreateSignedUrlForTest>(async (path) => ({
      data: { signedUrl: `https://signed.test/single/${path}` },
      error: null,
    }));
    const signer = createStorageUrlSigner(
      mockStorageClient({ createSignedUrl, createSignedUrls }),
    );

    const signedUrls = await signer.signedMediaUrls([
      "media/photo.jpg",
      "media/video.mp4",
    ]);

    expect([...signedUrls.entries()]).toEqual([
      ["media/photo.jpg", "https://signed.test/single/media/photo.jpg"],
      ["media/video.mp4", "https://signed.test/single/media/video.mp4"],
    ]);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrl).toHaveBeenCalledTimes(2);
  });

  it("keeps missing batch rows as null", async () => {
    const createSignedUrls = vi.fn<CreateSignedUrlsForTest>(async () => ({
      data: [
        {
          error: null,
          path: "media/photo.jpg",
          signedUrl: "https://signed.test/media/photo.jpg",
        },
        {
          error: null,
          path: null,
          signedUrl: "https://signed.test/ignored",
        },
      ],
      error: null,
    }));
    const signer = createStorageUrlSigner(mockStorageClient({ createSignedUrls }));

    const signedUrls = await signer.signedMediaUrls([
      "media/photo.jpg",
      "media/missing.jpg",
    ]);

    expect([...signedUrls.entries()]).toEqual([
      ["media/photo.jpg", "https://signed.test/media/photo.jpg"],
      ["media/missing.jpg", null],
    ]);
  });

  it("keeps per-path signing errors as null", async () => {
    const createSignedUrls = vi.fn<CreateSignedUrlsForTest>(async (paths) => ({
      data: paths.map((path) => ({
        error: path === "media/missing.jpg" ? "not found" : null,
        path,
        signedUrl:
          path === "media/missing.jpg" ? null : `https://signed.test/${path}`,
      })),
      error: null,
    }));
    const signer = createStorageUrlSigner(mockStorageClient({ createSignedUrls }));

    const signedUrls = await signer.signedMediaUrls([
      "media/photo.jpg",
      "media/missing.jpg",
    ]);

    expect([...signedUrls.entries()]).toEqual([
      ["media/photo.jpg", "https://signed.test/media/photo.jpg"],
      ["media/missing.jpg", null],
    ]);
  });

  it("keeps single-path fallback errors as null", async () => {
    const createSignedUrl = vi.fn<CreateSignedUrlForTest>(async (path) => {
      if (path === "media/throws.jpg") {
        throw new Error("storage failed");
      }

      return {
        data: path === "media/error.jpg" ? null : { signedUrl: path },
        error: path === "media/error.jpg" ? "not found" : null,
      };
    });
    const signer = createStorageUrlSigner(
      mockStorageClient({ createSignedUrl }),
    );

    const signedUrls = await signer.signedMediaUrls([
      "media/error.jpg",
      "media/throws.jpg",
    ]);

    expect([...signedUrls.entries()]).toEqual([
      ["media/error.jpg", null],
      ["media/throws.jpg", null],
    ]);
  });

  it("deduplicates node-type icon paths and keeps failed signs as null", async () => {
    const createSignedUrls = vi.fn<CreateSignedUrlsForTest>(async (paths) => ({
      data: paths.map((path) => ({
        error: path === "icons/missing.svg" ? "not found" : null,
        path,
        signedUrl:
          path === "icons/missing.svg" ? null : `https://signed.test/${path}`,
      })),
      error: null,
    }));
    const signer = createStorageUrlSigner(
      mockStorageClient({ createSignedUrls }),
    );
    const nodeTypes: NodeTypeRecord[] = [
      makeNodeType({ id: "type-1", icon_storage_path: "icons/pin.svg" }),
      makeNodeType({ id: "type-2", icon_storage_path: "icons/pin.svg" }),
      makeNodeType({ id: "type-3", icon_storage_path: "icons/missing.svg" }),
      makeNodeType({ id: "type-4", icon_storage_path: null }),
    ];

    await attachNodeTypeIconUrls(nodeTypes, signer);

    expect(nodeTypes.map((nodeType) => nodeType.iconSignedUrl)).toEqual([
      "https://signed.test/icons/pin.svg",
      "https://signed.test/icons/pin.svg",
      null,
      null,
    ]);
    expect(
      nodeTypes.map((nodeType) => Boolean(nodeType.iconSignedUrlExpiresAt)),
    ).toEqual([true, true, false, false]);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls).toHaveBeenCalledWith(
      ["icons/pin.svg", "icons/missing.svg"],
      SIGNED_URL_TTL_SECONDS,
    );
  });

  it("batches PDFs into short-lived same-origin Storage URLs", async () => {
    const createSignedUrls = vi.fn<CreateSignedUrlsForTest>(
      async (paths, expiresIn) => ({
        data: paths.map((path) => ({
          error: null,
          path,
          signedUrl:
            `https://project.supabase.co/storage/v1/object/sign/` +
            `walkthrough-assets/${encodeURIComponent(path)}?token=pdf-${expiresIn}`,
        })),
        error: null,
      }),
    );
    const signer = createStorageUrlSigner(
      mockStorageClient({ createSignedUrls }),
      { supabaseUrl: "https://project.supabase.co" },
    );

    const beforeExpiresAt = Date.now() + SIGNED_PDF_URL_TTL_SECONDS * 1000;
    const [first, second] = await Promise.all([
      signer.signedAssetUrlWithExpiry(
        makeAsset({ format: "pdf", storage_path: "floors/one.pdf" }),
      ),
      signer.signedAssetUrlWithExpiry(
        makeAsset({
          id: "asset-2",
          format: "pdf",
          storage_path: "floors/two.pdf",
        }),
      ),
    ]);
    const afterExpiresAt = Date.now() + SIGNED_PDF_URL_TTL_SECONDS * 1000;

    expect(first.signedUrl).toBe(
      "/storage/v1/object/sign/walkthrough-assets/floors%2Fone.pdf?token=pdf-300",
    );
    expect(second.signedUrl).toBe(
      "/storage/v1/object/sign/walkthrough-assets/floors%2Ftwo.pdf?token=pdf-300",
    );
    for (const signed of [first, second]) {
      expect(Date.parse(signed.signedUrlExpiresAt ?? "")).toBeGreaterThanOrEqual(
        beforeExpiresAt,
      );
      expect(Date.parse(signed.signedUrlExpiresAt ?? "")).toBeLessThanOrEqual(
        afterExpiresAt,
      );
    }
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls).toHaveBeenCalledWith(
      ["floors/one.pdf", "floors/two.pdf"],
      SIGNED_PDF_URL_TTL_SECONDS,
    );
  });

  it("uses the Cloudflare R2 link for a PDF only after Storage signs it", async () => {
    const createSignedUrls = vi.fn<CreateSignedUrlsForTest>(async (paths) => ({
      data: paths.map((path) => ({
        error: path === "floors/denied.pdf" ? "not allowed" : null,
        path,
        signedUrl:
          path === "floors/denied.pdf"
            ? null
            : `https://project.supabase.co/storage/v1/object/sign/walkthrough-assets/${path}?token=t`,
      })),
      error: null,
    }));
    const pdfR2Link = vi.fn(async (path: string) =>
      path === "floors/copied.pdf" ? `https://r2.test/${path}` : null,
    );
    const signer = createStorageUrlSigner(
      mockStorageClient({ createSignedUrls }),
      { supabaseUrl: "https://project.supabase.co", pdfR2Link },
    );

    const [copied, notYet, denied, photo] = await Promise.all([
      signer.signedAssetUrl(makeAsset({ format: "pdf", storage_path: "floors/copied.pdf" })),
      signer.signedAssetUrl(makeAsset({ format: "pdf", storage_path: "floors/new.pdf" })),
      signer.signedAssetUrl(makeAsset({ format: "pdf", storage_path: "floors/denied.pdf" })),
      signer.signedAssetUrl(makeAsset({ format: "jpg", storage_path: "floors/a.jpg" })),
    ]);

    expect(copied).toBe("https://r2.test/floors/copied.pdf");
    expect(notYet).toBe(
      "/storage/v1/object/sign/walkthrough-assets/floors/new.pdf?token=t",
    );
    expect(denied).toBeNull();
    expect(photo).toContain("project.supabase.co");
    expect(pdfR2Link.mock.calls.map(([path]) => path).sort()).toEqual([
      "floors/copied.pdf",
      "floors/new.pdf",
    ]);
  });

  it("uses the Cloudflare R2 link for photos and media only after Storage signs them, with deduplication and fallback", async () => {
    const createSignedUrls = vi.fn<CreateSignedUrlsForTest>(async (paths) => ({
      data: paths.map((path) => ({
        error: path === "media/denied.jpg" ? "not allowed" : null,
        path,
        signedUrl:
          path === "media/denied.jpg"
            ? null
            : `https://project.supabase.co/storage/v1/object/sign/walkthrough-assets/${path}?token=m`,
      })),
      error: null,
    }));
    const mediaR2Link = vi.fn(async (path: string) => {
      if (path === "media/copied.jpg" || path === "floors/raster.jpg") {
        return `https://r2.test/${path}`;
      }
      if (path === "media/throws.jpg") {
        throw new Error("r2 unavailable");
      }
      return null;
    });
    const signer = createStorageUrlSigner(
      mockStorageClient({ createSignedUrls }),
      { supabaseUrl: "https://project.supabase.co", mediaR2Link },
    );

    const [
      copied,
      copiedDup,
      copiedWithExpiry,
      notYet,
      errored,
      denied,
      rasterPlan,
    ] = await Promise.all([
      signer.signedMediaUrl("media/copied.jpg"),
      signer.signedMediaUrl("media/copied.jpg"),
      signer.signedMediaUrlWithExpiry("media/copied.jpg"),
      signer.signedMediaUrl("media/new.jpg"),
      signer.signedMediaUrl("media/throws.jpg"),
      signer.signedMediaUrl("media/denied.jpg"),
      signer.signedAssetUrl(
        makeAsset({ format: "jpg", storage_path: "floors/raster.jpg" }),
      ),
    ]);

    expect(copied).toBe("https://r2.test/media/copied.jpg");
    expect(copiedDup).toBe("https://r2.test/media/copied.jpg");
    expect(copiedWithExpiry.signedUrl).toBe("https://r2.test/media/copied.jpg");
    expect(copiedWithExpiry.signedUrlExpiresAt).toBeTruthy();
    expect(notYet).toBe(
      "https://project.supabase.co/storage/v1/object/sign/walkthrough-assets/media/new.jpg?token=m",
    );
    expect(errored).toBe(
      "https://project.supabase.co/storage/v1/object/sign/walkthrough-assets/media/throws.jpg?token=m",
    );
    expect(denied).toBeNull();
    expect(rasterPlan).toBe("https://r2.test/floors/raster.jpg");
    expect(mediaR2Link.mock.calls.map(([path]) => path).sort()).toEqual([
      "floors/raster.jpg",
      "media/copied.jpg",
      "media/new.jpg",
      "media/throws.jpg",
    ]);
  });
});

function mockStorageClient({
  createSignedUrl,
  createSignedUrls,
}: {
  createSignedUrl?: CreateSignedUrlForTest;
  createSignedUrls?: CreateSignedUrlsForTest;
} = {}): StorageClientForTest {
  const bucket: StorageBucketForTest = {};
  if (createSignedUrl) bucket.createSignedUrl = createSignedUrl;
  if (createSignedUrls) bucket.createSignedUrls = createSignedUrls;

  return {
    storage: {
      from: vi.fn(() => bucket),
    },
  };
}

function makeAsset(overrides: Partial<FloorAssetRecord> = {}): FloorAssetRecord {
  return {
    id: "asset-1",
    kind: "floor_plan",
    format: "jpg",
    storage_path: "floors/asset-1.jpg",
    original_filename: "asset-1.jpg",
    width: 100,
    height: 100,
    ...overrides,
  };
}

function makeNodeType(overrides: Partial<NodeTypeRecord>): NodeTypeRecord {
  return {
    id: "type-1",
    template_id: null,
    walkthrough_id: null,
    name: "Pin",
    color: null,
    fill_color: null,
    text_color: null,
    glyph: null,
    icon_storage_path: null,
    icon_mode: null,
    icon_offset_x: null,
    icon_offset_y: null,
    icon_scale: null,
    ...overrides,
  };
}
