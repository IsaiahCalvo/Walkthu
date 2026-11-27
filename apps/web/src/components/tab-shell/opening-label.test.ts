import { describe, expect, it } from "vitest";
import { openingLabel } from "./opening-label";

describe("openingLabel", () => {
  it("uses the document name without a .pdf suffix", () => {
    expect(openingLabel("Site plan.pdf")).toBe("Opening Site plan…");
  });

  it("adds the page when one is known", () => {
    expect(openingLabel("Quokka Import", 1)).toBe("Opening Quokka Import, page 1…");
  });

  it("falls back when the name is empty", () => {
    expect(openingLabel("")).toBe("Opening…");
  });
});
