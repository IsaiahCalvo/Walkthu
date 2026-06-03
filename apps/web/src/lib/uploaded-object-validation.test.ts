import { describe, expect, it, vi } from "vitest";
import { validateUploadedWalkthroughObject } from "./uploaded-object-validation";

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
      reason: "Uploaded file type is not allowed.",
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
      reason: "Uploaded file content does not match its type.",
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
