import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/app/actions/walkthrough-upload-actions", () => ({
  cancelExistingFloorAssetUploadAction: vi.fn(),
  cancelFloorAssetUploadAction: vi.fn(),
  createExistingFloorUploadUrlAction: vi.fn(),
  createSignedUploadUrlAction: vi.fn(),
  registerExistingFloorAssetAction: vi.fn(),
  registerFloorAssetAction: vi.fn(),
}));

vi.mock("./heic-photo", async (load) => ({
  ...(await load<typeof import("./heic-photo")>()),
  heicPhotoToJpeg: async (file: File) =>
    new File(["jpeg"], file.name.replace(/\.heic$/, ".jpg"), { type: "image/jpeg" }),
}));

vi.mock("./pdf-first-page-preview", () => ({
  createPdfFirstPagePreview: vi.fn(),
}));

import {
  uploadAndCreateWalkthrough,
  uploadFloorPlanToWalkthrough,
} from "./upload-flow";
import {
  cancelExistingFloorAssetUploadAction,
  cancelFloorAssetUploadAction,
  createExistingFloorUploadUrlAction,
  createSignedUploadUrlAction,
  registerExistingFloorAssetAction,
  registerFloorAssetAction,
} from "@/app/actions/walkthrough-upload-actions";
import { createPdfFirstPagePreview } from "./pdf-first-page-preview";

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
      createSignedUploadUrlAction as unknown as {
        mockResolvedValue: (v: unknown) => void;
      }
    ).mockResolvedValue({ ok: false, reason: "should-not-be-called" });
    (
      registerFloorAssetAction as unknown as {
        mockResolvedValue: (v: unknown) => void;
      }
    ).mockResolvedValue({ ok: true });
    (
      cancelFloorAssetUploadAction as unknown as {
        mockResolvedValue: (v: unknown) => void;
      }
    ).mockResolvedValue({ ok: true });
  });

  it("rejects .svg by extension (existing path)", async () => {
    const file = makeFile(
      '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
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
      '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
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
      '<?xml version="1.0"?><svg></svg>',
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
      '<!DOCTYPE svg PUBLIC ""><svg></svg>',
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

  it("accepts a real HEIC (ftyp box at offset 4) and sends it as a JPEG", async () => {
    const heic = new Uint8Array(64);
    // bytes 0-3: box size (irrelevant for sniff); bytes 4-11: 'ftypheic'
    const ftyp = new TextEncoder().encode("ftypheic");
    heic.set(ftyp, 4);
    const file = makeFile(heic, "legit.heic", "image/heic");
    await uploadAndCreateWalkthrough({ file, onProgress: () => {} });
    expect(createSignedUploadUrlAction).toHaveBeenCalledWith(
      expect.objectContaining({ fileName: "legit.jpg", fileType: "image/jpeg" }),
    );
  });
});

describe("uploadAndCreateWalkthrough — persisted PDF preview", () => {
  it("generates and uploads the bounded first-page JPEG before finalizing the PDF", async () => {
    const events: string[] = [];
    const previewBlob = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], {
      type: "image/jpeg",
    });
    vi.mocked(createPdfFirstPagePreview).mockResolvedValue({
      blob: previewBlob,
      width: 990,
      height: 1280,
    });
    vi.mocked(createSignedUploadUrlAction).mockResolvedValue({
      ok: true,
      walkthroughId: "walk-1",
      floorId: "floor-1",
      assetId: "pdf-1",
      uploadUrl: "https://storage.test/source",
      storagePath: "walk-1/source/plan.pdf",
      previewPersistence: "persisted",
      previewUpload: {
        assetId: "preview-1",
        uploadUrl: "https://storage.test/preview",
        storagePath: "walk-1/raster/first-page.jpg",
      },
    } as never);
    vi.mocked(registerFloorAssetAction).mockImplementation(async () => {
      events.push("finalize");
      return { ok: true };
    });

    class SuccessfulXhr {
      upload: { onprogress?: (event: ProgressEvent) => void } = {};
      status = 200;
      statusText = "OK";
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      ontimeout: (() => void) | null = null;
      private url = "";
      open(_method: string, url: string) {
        this.url = url;
      }
      setRequestHeader() {}
      send() {
        events.push(`upload:${this.url}`);
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal("XMLHttpRequest", SuccessfulXhr);

    const file = makeFile("%PDF-1.7\nfixture", "plan.pdf", "application/pdf");
    const result = await uploadAndCreateWalkthrough({
      file,
      onProgress: () => {},
    });

    expect(result).toEqual({
      ok: true,
      walkthroughId: "walk-1",
      floorId: "floor-1",
      assetId: "pdf-1",
    });
    expect(createPdfFirstPagePreview).toHaveBeenCalledWith(file);
    expect(createSignedUploadUrlAction).toHaveBeenCalledWith({
      fileName: "plan.pdf",
      fileSize: file.size,
      fileType: "application/pdf",
      preview: {
        fileSize: 4,
        fileType: "image/jpeg",
        width: 990,
        height: 1280,
      },
    });
    expect(events).toEqual([
      "upload:https://storage.test/source",
      "upload:https://storage.test/preview",
      "finalize",
    ]);
  });

  it("aborts and settles a slower preview PUT before rolling back a failed source PUT", async () => {
    const events: string[] = [];
    preparePdfPreview();
    vi.mocked(createSignedUploadUrlAction).mockResolvedValue(
      preparedUpload("https://storage.test/source-fails", "https://storage.test/preview-slow") as never,
    );
    vi.mocked(cancelFloorAssetUploadAction).mockImplementation(async () => {
      events.push("rollback");
      return { ok: true };
    });
    vi.stubGlobal("XMLHttpRequest", mixedOutcomeXhr(events, "source-fails"));

    const result = await uploadAndCreateWalkthrough({
      file: makeFile("%PDF-1.7\nfixture", "plan.pdf", "application/pdf"),
      onProgress: () => {},
    });

    expect(result.ok).toBe(false);
    expect(events).toEqual([
      "start:source-fails",
      "start:preview-slow",
      "fail:source-fails",
      "abort:preview-slow",
      "rollback",
    ]);
  });

  it("keeps Home PDF uploads working during legacy schema compatibility", async () => {
    const events: string[] = [];
    preparePdfPreview();
    vi.mocked(createSignedUploadUrlAction).mockResolvedValue({
      ok: true,
      walkthroughId: "walk-legacy",
      floorId: "floor-legacy",
      assetId: "pdf-legacy",
      uploadUrl: "https://storage.test/source-legacy",
      storagePath: "walk-legacy/source/plan.pdf",
      previewPersistence: "legacy",
    });
    vi.mocked(registerFloorAssetAction).mockImplementation(async () => {
      events.push("finalize");
      return { ok: true };
    });
    vi.stubGlobal("XMLHttpRequest", successfulXhr(events));

    await expect(
      uploadAndCreateWalkthrough({
        file: makeFile("%PDF-1.7\nfixture", "plan.pdf", "application/pdf"),
        onProgress: () => {},
      }),
    ).resolves.toEqual({
      ok: true,
      walkthroughId: "walk-legacy",
      floorId: "floor-legacy",
      assetId: "pdf-legacy",
    });
    expect(events).toEqual(["upload:source-legacy", "finalize"]);
  });
});

describe("uploadFloorPlanToWalkthrough", () => {
  it("persists a preview before activating a PDF floor in an existing walkthrough", async () => {
    const events: string[] = [];
    const previewBlob = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], {
      type: "image/jpeg",
    });
    vi.mocked(createPdfFirstPagePreview).mockResolvedValue({
      blob: previewBlob,
      width: 990,
      height: 1280,
    });
    vi.mocked(createExistingFloorUploadUrlAction).mockResolvedValue({
      ok: true,
      walkthroughId: "walk-existing",
      floorId: "floor-new",
      assetId: "pdf-new",
      uploadUrl: "https://storage.test/source-existing",
      storagePath: "walk-existing/source/plan.pdf",
      previewPersistence: "persisted",
      previewUpload: {
        assetId: "preview-new",
        uploadUrl: "https://storage.test/preview-existing",
        storagePath: "walk-existing/raster/first-page.jpg",
      },
    } as never);
    vi.mocked(registerExistingFloorAssetAction).mockImplementation(async () => {
      events.push("finalize-existing");
      return { ok: true };
    });
    vi.mocked(cancelExistingFloorAssetUploadAction).mockResolvedValue({
      ok: true,
    });

    class SuccessfulXhr {
      upload: { onprogress?: (event: ProgressEvent) => void } = {};
      status = 200;
      statusText = "OK";
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      ontimeout: (() => void) | null = null;
      private url = "";
      open(_method: string, url: string) {
        this.url = url;
      }
      setRequestHeader() {}
      send() {
        events.push(`upload:${this.url}`);
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal("XMLHttpRequest", SuccessfulXhr);

    const file = makeFile("%PDF-1.7\nfixture", "plan.pdf", "application/pdf");
    const result = await uploadFloorPlanToWalkthrough({
      walkthroughId: "walk-existing",
      floorName: "Floor 1",
      levelIndex: 0,
      file,
      onProgress: () => {},
    });

    expect(result).toEqual({
      ok: true,
      walkthroughId: "walk-existing",
      floorId: "floor-new",
    });
    expect(createExistingFloorUploadUrlAction).toHaveBeenCalledWith({
      walkthroughId: "walk-existing",
      floorName: "Floor 1",
      levelIndex: 0,
      fileName: "plan.pdf",
      fileSize: file.size,
      fileType: "application/pdf",
      preview: {
        fileSize: 4,
        fileType: "image/jpeg",
        width: 990,
        height: 1280,
      },
    });
    expect(events).toEqual([
      "upload:https://storage.test/source-existing",
      "upload:https://storage.test/preview-existing",
      "finalize-existing",
    ]);
    expect(cancelExistingFloorAssetUploadAction).not.toHaveBeenCalled();
  });

  it("aborts and settles a slower source PUT before rolling back a failed preview PUT", async () => {
    const events: string[] = [];
    preparePdfPreview();
    vi.mocked(createExistingFloorUploadUrlAction).mockResolvedValue({
      ...preparedUpload(
        "https://storage.test/source-slow",
        "https://storage.test/preview-fails",
      ),
      walkthroughId: "walk-existing",
      floorId: "floor-new",
      assetId: "pdf-new",
    } as never);
    vi.mocked(cancelExistingFloorAssetUploadAction).mockImplementation(
      async () => {
        events.push("rollback");
        return { ok: true };
      },
    );
    vi.stubGlobal("XMLHttpRequest", mixedOutcomeXhr(events, "preview-fails"));

    const result = await uploadFloorPlanToWalkthrough({
      walkthroughId: "walk-existing",
      floorName: "Floor 1",
      levelIndex: 0,
      file: makeFile("%PDF-1.7\nfixture", "plan.pdf", "application/pdf"),
      onProgress: () => {},
    });

    expect(result.ok).toBe(false);
    expect(events).toEqual([
      "start:source-slow",
      "start:preview-fails",
      "fail:preview-fails",
      "abort:source-slow",
      "rollback",
    ]);
  });

  it("keeps Add-floor PDF uploads working during legacy schema compatibility", async () => {
    const events: string[] = [];
    preparePdfPreview();
    vi.mocked(createExistingFloorUploadUrlAction).mockResolvedValue({
      ok: true,
      walkthroughId: "walk-existing",
      floorId: "floor-legacy",
      assetId: "pdf-legacy",
      uploadUrl: "https://storage.test/source-existing-legacy",
      storagePath: "walk-existing/source/plan.pdf",
      previewPersistence: "legacy",
    });
    vi.mocked(registerExistingFloorAssetAction).mockImplementation(async () => {
      events.push("finalize-existing");
      return { ok: true };
    });
    vi.stubGlobal("XMLHttpRequest", successfulXhr(events));

    await expect(
      uploadFloorPlanToWalkthrough({
        walkthroughId: "walk-existing",
        floorName: "Floor 2",
        levelIndex: 2,
        file: makeFile("%PDF-1.7\nfixture", "plan.pdf", "application/pdf"),
        onProgress: () => {},
      }),
    ).resolves.toEqual({
      ok: true,
      walkthroughId: "walk-existing",
      floorId: "floor-legacy",
    });
    expect(events).toEqual([
      "upload:source-existing-legacy",
      "finalize-existing",
    ]);
  });
});

function preparePdfPreview() {
  vi.mocked(createPdfFirstPagePreview).mockResolvedValue({
    blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], {
      type: "image/jpeg",
    }),
    width: 990,
    height: 1280,
  });
}

function preparedUpload(sourceUrl: string, previewUrl: string) {
  return {
    ok: true,
    walkthroughId: "walk-1",
    floorId: "floor-1",
    assetId: "pdf-1",
    uploadUrl: sourceUrl,
    storagePath: "walk-1/source/plan.pdf",
    previewPersistence: "persisted",
    previewUpload: {
      assetId: "preview-1",
      uploadUrl: previewUrl,
      storagePath: "walk-1/raster/first-page.jpg",
    },
  };
}

function successfulXhr(events: string[]) {
  return class SuccessfulXhr {
    upload: { onprogress?: (event: ProgressEvent) => void } = {};
    status = 200;
    statusText = "OK";
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    ontimeout: (() => void) | null = null;
    onabort: (() => void) | null = null;
    private label = "";

    open(_method: string, url: string) {
      this.label = url.split("/").at(-1) ?? url;
    }
    setRequestHeader() {}
    send() {
      events.push(`upload:${this.label}`);
      queueMicrotask(() => this.onload?.());
    }
    abort() {
      this.onabort?.();
    }
  };
}

function mixedOutcomeXhr(events: string[], failingSuffix: string) {
  return class MixedOutcomeXhr {
    upload: { onprogress?: (event: ProgressEvent) => void } = {};
    status = 0;
    statusText = "";
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    ontimeout: (() => void) | null = null;
    onabort: (() => void) | null = null;
    private label = "";

    open(_method: string, url: string) {
      this.label = url.split("/").at(-1) ?? url;
    }
    setRequestHeader() {}
    send() {
      events.push(`start:${this.label}`);
      if (this.label === failingSuffix) {
        queueMicrotask(() => {
          events.push(`fail:${this.label}`);
          this.onerror?.();
        });
      }
    }
    abort() {
      events.push(`abort:${this.label}`);
      this.onabort?.();
    }
  };
}
