import { describe, expect, it } from "vitest";
import { surveySpreadSettings } from "./engine-settings-bridge";

describe("Walkthru's page view in Survey's words", () => {
  it("maps spreads, grid columns and scroll", () => {
    expect(surveySpreadSettings("single", 3, "down")).toEqual({ spread: "single", direction: "vertical", continuous: true });
    expect(surveySpreadSettings("grid", 4, "across")).toEqual({ spread: "grid-4", direction: "horizontal", continuous: true });
    expect(surveySpreadSettings("double", "auto", "paged")).toEqual({ spread: "double", direction: "vertical", continuous: false });
  });
});
