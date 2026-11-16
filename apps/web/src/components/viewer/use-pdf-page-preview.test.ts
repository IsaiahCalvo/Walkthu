import { describe, expect, it, vi } from "vitest";
import {
  pagePreviewMemoryKey,
  previewFillOrder,
  recalledPagePreview,
  rememberPagePreview,
} from "./use-pdf-page-preview";

describe("page previews", () => {
  it("fills the pages on screen first, then outward, ahead before behind", () => {
    expect(previewFillOrder(new Set([5, 6]), 10, 2)).toEqual([5, 6, 7, 4, 8, 3]);
    expect(previewFillOrder([0], 3, 4)).toEqual([0, 1, 2]);
    expect(previewFillOrder([], 10, 2)).toEqual([]);
  });

  it("keys previews like the Sheets panel cache when the file has a device key", () => {
    expect(
      pagePreviewMemoryKey({ assetId: "a", storagePath: "p.pdf" }, "f:a", 3),
    ).toBe("a|p.pdf|3");
    expect(pagePreviewMemoryKey(null, "f:a", 3)).toBe("f:a|3");
  });

  it("remembers previews in memory", () => {
    const preview = { src: "data:image/jpeg;base64,AA", width: 10, height: 8 };
    const key = `test-${Math.random()}`;
    expect(recalledPagePreview(key)).toBeNull();
    rememberPagePreview(key, preview);
    expect(recalledPagePreview(key)).toBe(preview);
  });

  it("keeps at most a bounded number of previews in memory", () => {
    const preview = { src: "data:image/jpeg;base64,AA", width: 10, height: 8 };
    const first = `bound-${Math.random()}`;
    rememberPagePreview(first, preview);
    for (let i = 0; i < 450; i += 1) rememberPagePreview(`bound-fill-${i}`, preview);
    expect(recalledPagePreview(first)).toBeNull();
    expect(recalledPagePreview("bound-fill-449")).toBe(preview);
    vi.restoreAllMocks();
  });
});

describe("pagePreviewScale", () => {
  it("keeps the small scale for big drawings and draws small pages larger", async () => {
    const { pagePreviewScale, PAGE_PREVIEW_SCALE } = await import("./use-pdf-page-preview");
    expect(pagePreviewScale(2592)).toBe(PAGE_PREVIEW_SCALE);
    expect(pagePreviewScale(792) * 792).toBeCloseTo(260);
    expect(pagePreviewScale(100)).toBe(1);
    expect(pagePreviewScale(0)).toBe(PAGE_PREVIEW_SCALE);
  });
});
