import { describe, expect, it } from "vitest";
import { annotationName, cssPixelsToPdfPoints } from "./pdf-export-shared";

describe("PDF export shared units and identity", () => {
  it("converts CSS px at 96dpi to PDF points at 72dpi", () => {
    expect(cssPixelsToPdfPoints(1)).toBe(0.75);
    expect(cssPixelsToPdfPoints(8)).toBe(6);
    expect(cssPixelsToPdfPoints(500)).toBe(150);
  });

  it("requires deterministic annotation names", () => {
    expect(annotationName("saved-id")).toBe("saved-id");
    expect(() => annotationName("")).toThrow(/required/i);
  });
});
