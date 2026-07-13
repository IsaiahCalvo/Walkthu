import { describe, expect, it } from "vitest";
import {
  bumpPageBaseScales,
  initialPageLoadIndices,
  initialRenderedPageIndices,
  replaceRenderedPageIndices,
} from "./pdf-renderer-model";

describe("PDF renderer model", () => {
  it("starts with the eager first-page window", () => {
    expect([...initialRenderedPageIndices()]).toEqual([0]);
  });

  it("gives page one sole initial render priority", () => {
    expect(initialPageLoadIndices(1)).toEqual([0]);
    expect(initialPageLoadIndices(3)).toEqual([0]);
    expect(initialPageLoadIndices(36)).toEqual([0]);
  });

  it("caps initial render targets for long documents", () => {
    expect(initialPageLoadIndices(21)).toEqual([0]);
  });

  it("returns the existing rendered set when the window is unchanged", () => {
    const previous = new Set([0, 1]);
    expect(replaceRenderedPageIndices(previous, [1, 0])).toBe(previous);
  });

  it("replaces the mounted raster window instead of retaining visited pages", () => {
    const previous = new Set([0, 1]);
    expect([...replaceRenderedPageIndices(previous, [1, 2])]).toEqual([1, 2]);
  });

  it("only bumps page base scales upward", () => {
    const previous = { 1: 3 };
    expect(bumpPageBaseScales(previous, [1], 2, 2)).toBe(previous);
    expect(bumpPageBaseScales(previous, [0, 1], 4, 2)).toEqual({ 0: 4, 1: 4 });
  });
});
