import { describe, expect, it } from "vitest";
import {
  addRenderedPageIndices,
  bumpPageBaseScales,
  initialPageLoadIndices,
  initialRenderedPageIndices,
} from "./pdf-renderer-model";

describe("PDF renderer model", () => {
  it("starts with the eager first-page window", () => {
    expect([...initialRenderedPageIndices()]).toEqual([0]);
  });

  it("renders only the initial page window for short documents", () => {
    expect(initialPageLoadIndices(1)).toEqual([0]);
    expect(initialPageLoadIndices(3)).toEqual([0]);
    expect(initialPageLoadIndices(20)).toEqual([0]);
  });

  it("caps initial render targets for long documents", () => {
    expect(initialPageLoadIndices(21)).toEqual([0]);
  });

  it("returns the existing rendered set when no pages are added", () => {
    const previous = new Set([0, 1]);
    expect(addRenderedPageIndices(previous, [0, 1])).toBe(previous);
  });

  it("adds missing rendered page indices", () => {
    const previous = new Set([0, 1]);
    expect([...addRenderedPageIndices(previous, [1, 2])]).toEqual([0, 1, 2]);
  });

  it("only bumps page base scales upward", () => {
    const previous = { 1: 3 };
    expect(bumpPageBaseScales(previous, [1], 2, 2)).toBe(previous);
    expect(bumpPageBaseScales(previous, [0, 1], 4, 2)).toEqual({ 0: 4, 1: 4 });
  });
});
