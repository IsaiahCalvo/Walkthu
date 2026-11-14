import { describe, expect, it } from "vitest";
import { PAGE_SIZE_PRESETS, presetPageSizePt } from "./page-sizes";
import { MAX_PAGE_SIDE_PT, MIN_PAGE_SIDE_PT } from "./page-order";

describe("page size presets", () => {
  it("turns a preset for landscape", () => {
    expect(presetPageSizePt("arch-d", "portrait")).toEqual({ widthPt: 1728, heightPt: 2592 });
    expect(presetPageSizePt("arch-d", "landscape")).toEqual({ widthPt: 2592, heightPt: 1728 });
    expect(presetPageSizePt("a4", "portrait")).toEqual({ widthPt: 595.28, heightPt: 841.89 });
    expect(presetPageSizePt("nope", "portrait")).toBeNull();
  });

  it("keeps every preset inside the sizes a page order accepts", () => {
    for (const preset of PAGE_SIZE_PRESETS) {
      for (const side of [preset.widthPt, preset.heightPt]) {
        expect(side).toBeGreaterThanOrEqual(MIN_PAGE_SIDE_PT);
        expect(side).toBeLessThanOrEqual(MAX_PAGE_SIDE_PT);
      }
    }
  });
});
