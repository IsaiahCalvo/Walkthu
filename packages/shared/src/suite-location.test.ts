import { describe, expect, it } from "vitest";
import {
  NODE_LOCATION_MAX,
  formatSuiteLocation,
  normalizeSuiteText,
} from "./suite-location";

describe("normalizeSuiteText", () => {
  it("treats blank and missing values as not set", () => {
    expect(normalizeSuiteText("   ", "Location", 10)).toEqual({ ok: true, value: null });
    expect(normalizeSuiteText(undefined, "Location", 10)).toEqual({ ok: true, value: null });
    expect(normalizeSuiteText(null, "Location", 10)).toEqual({ ok: true, value: null });
  });

  it("trims text", () => {
    expect(normalizeSuiteText("  Kitchen ", "Location", 10)).toEqual({
      ok: true,
      value: "Kitchen",
    });
  });

  it("rejects values that are too long or not text", () => {
    expect(normalizeSuiteText("x".repeat(NODE_LOCATION_MAX + 1), "Location", NODE_LOCATION_MAX).ok).toBe(false);
    expect(normalizeSuiteText(5, "Location", 10).ok).toBe(false);
  });
});

describe("formatSuiteLocation", () => {
  it("joins the parts that are set, in Building, Wing, Floor, Location order", () => {
    expect(
      formatSuiteLocation({ building: "HP 20", wing: null, floorLabel: "Level 2", location: "Kitchen" }),
    ).toBe("HP 20 · Level 2 · Kitchen");
    expect(formatSuiteLocation({})).toBe("");
  });
});
