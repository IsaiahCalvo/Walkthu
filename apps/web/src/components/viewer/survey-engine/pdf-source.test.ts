import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/device-cache/pdf-byte-cache", () => ({
  loadCachedPdfBytesWithin: vi.fn(async () => null),
  storePdfBytes: vi.fn(async () => true),
}));
vi.mock("../pdf-r2-fallback", () => ({
  pdfFallbackFileUrl: (url: string) => (url.includes("r2") ? "/api/file" : null),
  reportMissingR2Copy: vi.fn(),
}));

import { loadCachedPdfBytesWithin } from "@/lib/device-cache/pdf-byte-cache";
import { openFloorPdf, resolvePdfDeviceSource } from "./pdf-source";

type Doc = { numPages: number; getData?: () => Promise<Uint8Array> };
const doc: Doc = { numPages: 2 };

function opener(fail: (params: Record<string, unknown>) => boolean) {
  const calls: Array<Record<string, unknown>> = [];
  const open = (params: Record<string, unknown>) => {
    calls.push(params);
    return {
      promise: fail(params) ? Promise.reject<Doc>(new Error("no")) : Promise.resolve(doc),
      destroy: vi.fn(),
    };
  };
  return { open, calls };
}

describe("where a floor's PDF opens from", () => {
  it("reads this device's copy first when it has one", async () => {
    vi.mocked(loadCachedPdfBytesWithin).mockResolvedValueOnce(new Uint8Array([1, 2]));
    await expect(resolvePdfDeviceSource("https://x/a.pdf", { assetId: "a", storagePath: "p" })).resolves.toMatchObject({ kind: "device" });
    await expect(resolvePdfDeviceSource("https://x/a.pdf", null)).resolves.toEqual({ kind: "network", url: "https://x/a.pdf" });
  });

  it("falls back from a bad device copy to the link, and from a dead R2 link to the app's file route", async () => {
    vi.mocked(loadCachedPdfBytesWithin).mockResolvedValueOnce(new Uint8Array([9]));
    const first = opener((params) => "data" in params);
    await expect(
      openFloorPdf<Doc>({ signedUrl: "https://x/a.pdf", assetId: "a", storagePath: null, open: first.open, params: { isEvalSupported: false } }),
    ).resolves.toMatchObject({ source: "network", url: "https://x/a.pdf" });

    const second = opener((params) => params.url === "https://r2/a.pdf");
    const opened = await openFloorPdf<Doc>({ signedUrl: "https://r2/a.pdf", assetId: "a", storagePath: null, open: second.open, params: {} });
    expect(opened.url).toBe("/api/file");
    expect(second.calls.map((c) => c.url)).toEqual(["https://r2/a.pdf", "/api/file"]);
  });

  it("gives up on a link that is neither", async () => {
    const third = opener(() => true);
    await expect(
      openFloorPdf<Doc>({ signedUrl: "https://x/a.pdf", assetId: "a", storagePath: null, open: third.open, params: {} }),
    ).rejects.toThrow("no");
  });
});
