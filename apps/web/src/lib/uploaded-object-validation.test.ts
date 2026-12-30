import { describe, expect, it, vi } from "vitest";
import {
  mimeMatchesBytes,
  validateUploadedWalkthroughObject,
  validateUploadedWalkthroughObjectRange,
} from "./uploaded-object-validation";

vi.mock("server-only", () => ({}));

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

describe("validateUploadedWalkthroughObject", () => {
  it("rejects allowlisted uploads when Storage returns no MIME type", async () => {
    const result = await validateUploadedWalkthroughObject({
      supabase: supabaseWithBlob(new Blob([PNG_BYTES])),
      storagePath: "owner/walkthroughs/walk/media/file.png",
      maxBytes: 1024,
      plan: "developer",
      allowedMimeTypes: new Set(["image/png"]),
    });

    expect(result).toEqual({
      ok: false,
      reason: "This kind of file can’t be added here.",
    });
  });

  it("rejects files whose content does not match the declared MIME type", async () => {
    const result = await validateUploadedWalkthroughObject({
      supabase: supabaseWithBlob(new Blob(["not a png"], { type: "image/png" })),
      storagePath: "owner/walkthroughs/walk/media/file.png",
      maxBytes: 1024,
      plan: "developer",
      allowedMimeTypes: new Set(["image/png"]),
    });

    expect(result).toEqual({
      ok: false,
      reason: "This file couldn’t be read. It may be damaged, or have the wrong ending in its name.",
    });
  });

  it("accepts files whose declared MIME type and magic bytes match", async () => {
    const result = await validateUploadedWalkthroughObject({
      supabase: supabaseWithBlob(new Blob([PNG_BYTES], { type: "image/png" })),
      storagePath: "owner/walkthroughs/walk/media/file.png",
      maxBytes: 1024,
      plan: "developer",
      allowedMimeTypes: new Set(["image/png"]),
    });

    expect(result).toEqual({
      ok: true,
      sizeBytes: PNG_BYTES.byteLength,
      mimeType: "image/png",
    });
  });
});

describe("a PDF with bytes in front of its header", () => {
  const check = (bytes: BlobPart[]) =>
    validateUploadedWalkthroughObject({
      supabase: supabaseWithBlob(new Blob(bytes, { type: "application/pdf" })),
      storagePath: "owner/walkthroughs/walk/floors/plan.pdf",
      maxBytes: 4096,
      plan: "developer",
      allowedMimeTypes: new Set(["application/pdf"]),
    });

  it("is taken, as PDF readers take it", async () => {
    expect((await check(["%PDF-1.7\n"])).ok).toBe(true);
    expect((await check(["\r\n\r\nscanned\n%PDF-1.7\n"])).ok).toBe(true);
    expect((await check([" ".repeat(900), "%PDF-1.7\n"])).ok).toBe(true);
  });

  it("is refused when the header is past the first 1024 bytes, or not there", async () => {
    expect((await check([" ".repeat(1100), "%PDF-1.7\n"])).ok).toBe(false);
    expect((await check(["<html>Sign in to download plan.pdf</html>"])).ok).toBe(false);
  });
});

describe("validateUploadedWalkthroughObjectRange", () => {
  const MP4_BYTES = new Uint8Array([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
    0x4d, 0x34, 0x41, 0x20, 0x00, 0x00, 0x00, 0x00,
    0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x32,
  ]);

  it("validates metadata and only reads a ranged audio header", async () => {
    const client = rangedSupabase({
      size: MP4_BYTES.byteLength,
      mimetype: "audio/mp4",
    });
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(MP4_BYTES, {
        status: 206,
        headers: {
          "content-range": `bytes 0-${MP4_BYTES.byteLength - 1}/${MP4_BYTES.byteLength}`,
          "content-type": "audio/mp4",
        },
      }),
    );

    const result = await validateUploadedWalkthroughObjectRange({
      supabase: client as never,
      quotaSupabase: client,
      storagePath: "owner/walkthroughs/walk/recordings/recording.m4a",
      maxBytes: 100 * 1024 * 1024,
      expectedSizeBytes: MP4_BYTES.byteLength,
      plan: "free",
      allowedMimeTypes: new Set(["audio/mp4"]),
      fetchImpl,
    });

    expect(result).toEqual({
      ok: true,
      sizeBytes: MP4_BYTES.byteLength,
      mimeType: "audio/mp4",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://signed.example/audio",
      expect.objectContaining({
        headers: { range: "bytes=0-63" },
        cache: "no-store",
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("keeps the file when only the storage check failed", async () => {
    const client = rangedSupabase({ size: MP4_BYTES.byteLength, mimetype: "audio/mp4" });
    client.rpc.mockResolvedValue({ data: null, error: { message: "statement timeout" } } as never);
    const result = await validateUploadedWalkthroughObjectRange({
      supabase: client as never,
      quotaSupabase: client,
      storagePath: "owner/walkthroughs/walk/recordings/recording.m4a",
      maxBytes: 100 * 1024 * 1024,
      expectedSizeBytes: MP4_BYTES.byteLength,
      plan: "free",
      allowedMimeTypes: new Set(["audio/mp4"]),
      fetchImpl: vi.fn().mockResolvedValue(
        new Response(MP4_BYTES, {
          status: 206,
          headers: {
            "content-range": `bytes 0-${MP4_BYTES.byteLength - 1}/${MP4_BYTES.byteLength}`,
            "content-type": "audio/mp4",
          },
        }),
      ),
    });
    expect(result).toMatchObject({ ok: false, code: "storage_unavailable", quarantine: false });
  });

  it("rejects MIME spoofing from ranged bytes", async () => {
    const client = rangedSupabase({ size: 12, mimetype: "audio/mp4" });
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(new Uint8Array(12), {
        status: 206,
        headers: {
          "content-range": "bytes 0-11/12",
          "content-type": "audio/mp4",
        },
      }),
    );

    const result = await validateUploadedWalkthroughObjectRange({
      supabase: client as never,
      quotaSupabase: client,
      storagePath: "owner/walkthroughs/walk/recordings/recording.m4a",
      maxBytes: 100 * 1024 * 1024,
      expectedSizeBytes: 12,
      plan: "free",
      allowedMimeTypes: new Set(["audio/mp4"]),
      fetchImpl,
    });

    expect(result).toEqual({
      ok: false,
      code: "content_mismatch",
      reason: "This audio couldn’t be read. It may be damaged, or have the wrong ending in its name.",
      quarantine: true,
    });
  });

  it("rejects a storage server that ignores Range without reading the body", async () => {
    const client = rangedSupabase({ size: 1024, mimetype: "audio/mp4" });
    const cancel = vi.fn().mockResolvedValue(undefined);
    const fetchImpl = vi.fn().mockResolvedValue({
      status: 200,
      headers: new Headers({ "content-type": "audio/mp4" }),
      body: { cancel },
      arrayBuffer: vi.fn(),
    });

    const result = await validateUploadedWalkthroughObjectRange({
      supabase: client as never,
      quotaSupabase: client,
      storagePath: "owner/walkthroughs/walk/recordings/recording.m4a",
      maxBytes: 100 * 1024 * 1024,
      expectedSizeBytes: 1024,
      plan: "free",
      allowedMimeTypes: new Set(["audio/mp4"]),
      fetchImpl: fetchImpl as never,
    });

    expect(result).toMatchObject({
      ok: false,
      code: "storage_unavailable",
      quarantine: false,
    });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect((await fetchImpl.mock.results[0]!.value).arrayBuffer).not.toHaveBeenCalled();
  });

  it("cancels a lying ranged response after the 64-byte cap", async () => {
    const client = rangedSupabase({ size: 1024, mimetype: "audio/mp4" });
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(65));
      },
      cancel,
    });
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(stream, {
        status: 206,
        headers: {
          "content-range": "bytes 0-63/1024",
          "content-type": "audio/mp4",
        },
      }),
    );

    const result = await validateUploadedWalkthroughObjectRange({
      supabase: client as never,
      quotaSupabase: client,
      storagePath: "owner/walkthroughs/walk/recording-uploads/recording.m4a",
      maxBytes: 100 * 1024 * 1024,
      expectedSizeBytes: 1024,
      plan: "free",
      allowedMimeTypes: new Set(["audio/mp4"]),
      fetchImpl,
    });

    expect(result).toMatchObject({
      ok: false,
      code: "content_mismatch",
    });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("recognizes raw ADTS AAC magic bytes", () => {
    expect(mimeMatchesBytes("audio/aac", new Uint8Array([0xff, 0xf1, 0x50]))).toBe(
      true,
    );
    expect(mimeMatchesBytes("audio/aac", new Uint8Array([0x00, 0xf1, 0x50]))).toBe(
      false,
    );
  });
});

function supabaseWithBlob(blob: Blob) {
  return {
    storage: {
      from: vi.fn(() => ({
        download: vi.fn(async () => ({ data: blob, error: null })),
        remove: vi.fn(async () => ({ error: null })),
      })),
    },
  } as never;
}

function rangedSupabase(metadata: Record<string, unknown>) {
  return {
    rpc: vi.fn(async () => ({ data: 0, error: null })),
    storage: {
      from: vi.fn(() => ({
        list: vi.fn(async () => ({
          data: [{ name: "recording.m4a", metadata }],
          error: null,
        })),
        createSignedUrl: vi.fn(async () => ({
          data: { signedUrl: "https://signed.example/audio" },
          error: null,
        })),
        remove: vi.fn(async () => ({ error: null })),
      })),
    },
  };
}
