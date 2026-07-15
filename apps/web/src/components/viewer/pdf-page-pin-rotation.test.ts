import { describe, expect, it } from "vitest";
import {
  normalizePdfPageRotation,
} from "./pdf-page-pin-rotation";

describe("PDF page pin rotation", () => {
  it("normalizes intrinsic PDF rotations", () => {
    expect(normalizePdfPageRotation(0)).toBe(0);
    expect(normalizePdfPageRotation(90)).toBe(90);
    expect(normalizePdfPageRotation(450)).toBe(90);
    expect(normalizePdfPageRotation(-90)).toBe(270);
    expect(normalizePdfPageRotation(45)).toBe(0);
    expect(normalizePdfPageRotation(Number.NaN)).toBe(0);
  });
});
