import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getPrototypeRenderCacheEntry,
  getPrototypeRenderCacheSize,
  getPrototypeRenderCacheSnapshotForTest,
  resetPrototypeRenderCacheForTest,
  setPrototypeRenderCacheEntry,
} from "./embedpdf-prototype-render-cache";

describe("embedpdf prototype render cache", () => {
  beforeEach(() => {
    resetPrototypeRenderCacheForTest();
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns cached entries and refreshes their recency", () => {
    vi.spyOn(performance, "now")
      .mockReturnValueOnce(10)
      .mockReturnValueOnce(50);

    const blob = new Blob(["page"]);
    setPrototypeRenderCacheEntry("doc:1", blob);

    expect(getPrototypeRenderCacheEntry("doc:1")).toEqual({
      blob,
      lastUsed: 50,
    });
    expect(getPrototypeRenderCacheEntry("missing")).toBeNull();
  });

  it("prunes least recently used entries after the cache max", () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);

    for (let index = 0; index < 81; index += 1) {
      now = index;
      setPrototypeRenderCacheEntry(`entry-${index}`, new Blob([String(index)]));
    }

    expect(getPrototypeRenderCacheSize()).toBe(80);
    expect(getPrototypeRenderCacheEntry("entry-0")).toBeNull();
    expect(getPrototypeRenderCacheEntry("entry-80")).not.toBeNull();
    expect(getPrototypeRenderCacheSnapshotForTest().at(0)?.key).toBe("entry-1");
  });
});
