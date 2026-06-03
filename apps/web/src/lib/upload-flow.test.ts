import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/app/actions/walkthrough-upload-actions", () => ({
  cancelFloorAssetUploadAction: vi.fn(),
  createSignedUploadUrlAction: vi.fn(),
  registerFloorAssetAction: vi.fn(),
}));

import { uploadAndCreateWalkthrough } from "./upload-flow";
import {
  cancelFloorAssetUploadAction,
  createSignedUploadUrlAction,
  registerFloorAssetAction,
} from "@/app/actions/walkthrough-upload-actions";

function makeFile(
  bytes: Uint8Array | string,
  name: string,
  type: string,
): File {
  const src =
    typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  // Copy into a fresh ArrayBuffer-backed Uint8Array so the BlobPart type
  // (ArrayBufferView<ArrayBuffer>) is satisfied under strict TS.
  const copy = new Uint8Array(src.byteLength);
  copy.set(src);
  return new File([copy], name, { type });
}

describe("uploadAndCreateWalkthrough — SVG prefix sniff", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Mock the network half so success paths don't crash; the SVG cases must
    // never reach these. The "proceeds past sniff" cases assert the mock was
    // called once — the action returns ok:false so we short-circuit before
    // touching XHR.
    (
      createSignedUploadUrlAction as unknown as { mockResolvedValue: (v: unknown) => void }
    ).mockResolvedValue({ ok: false, reason: "should-not-be-called" });
    (
      registerFloorAssetAction as unknown as { mockResolvedValue: (v: unknown) => void }
    ).mockResolvedValue({ ok: true });
    (
      cancelFloorAssetUploadAction as unknown as { mockResolvedValue: (v: unknown) => void }
    ).mockResolvedValue({ ok: true });
  });

  it("rejects .svg by extension (existing path)", async () => {
    const file = makeFile(
      "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>",
      "floor.svg",
      "image/svg+xml",
    );
    const out = await uploadAndCreateWalkthrough({
      file,
      onProgress: () => {},
    });
    expect(out.ok).toBe(false);
    expect((out as { code?: string }).code).toBe("unsupported_format");
    expect(createSignedUploadUrlAction).not.toHaveBeenCalled();
  });

  it("rejects plain <svg ...> renamed as .png", async () => {
    const file = makeFile(
      "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>",
      "evil.png",
      "image/png",
    );
    const out = await uploadAndCreateWalkthrough({
      file,
      onProgress: () => {},
    });
    expect(out.ok).toBe(false);
    expect((out as { code?: string }).code).toBe("unsupported_format");
    expect(createSignedUploadUrlAction).not.toHaveBeenCalled();
  });

  it("rejects <?xml ...?><svg> renamed as .png", async () => {
    const file = makeFile(
      "<?xml version=\"1.0\"?><svg></svg>",
      "evil.png",
      "image/png",
    );
    const out = await uploadAndCreateWalkthrough({
      file,
      onProgress: () => {},
    });
    expect(out.ok).toBe(false);
    expect((out as { code?: string }).code).toBe("unsupported_format");
  });

  it("rejects <!DOCTYPE svg><svg> renamed as .png", async () => {
    const file = makeFile(
      "<!DOCTYPE svg PUBLIC \"\"><svg></svg>",
      "evil.png",
      "image/png",
    );
    const out = await uploadAndCreateWalkthrough({
      file,
      onProgress: () => {},
    });
    expect(out.ok).toBe(false);
    expect((out as { code?: string }).code).toBe("unsupported_format");
  });

  it("accepts a real PNG (89 50 4E 47 magic) and reaches the server action", async () => {
    const png = new Uint8Array(64);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    const file = makeFile(png, "legit.png", "image/png");
    await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
    expect(createSignedUploadUrlAction).toHaveBeenCalledTimes(1);
  });

  it("accepts a real JPEG (FF D8 FF E0 magic) and reaches the server action", async () => {
    const jpg = new Uint8Array(64);
    jpg.set([0xff, 0xd8, 0xff, 0xe0], 0);
    const file = makeFile(jpg, "legit.jpg", "image/jpeg");
    await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
    expect(createSignedUploadUrlAction).toHaveBeenCalledTimes(1);
  });

  it("accepts a real PDF (%PDF- magic) and reaches the server action", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.7\n" + "\0".repeat(56));
    const file = makeFile(pdf, "legit.pdf", "application/pdf");
    await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
    expect(createSignedUploadUrlAction).toHaveBeenCalledTimes(1);
  });

  it("accepts a real HEIC (ftyp box at offset 4) and reaches the server action", async () => {
    const heic = new Uint8Array(64);
    // bytes 0-3: box size (irrelevant for sniff); bytes 4-11: 'ftypheic'
    const ftyp = new TextEncoder().encode("ftypheic");
    heic.set(ftyp, 4);
    const file = makeFile(heic, "legit.heic", "image/heic");
    await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
    expect(createSignedUploadUrlAction).toHaveBeenCalledTimes(1);
  });
});
