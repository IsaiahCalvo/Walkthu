import { describe, expect, it } from "vitest";
import { deriveWalkthroughName } from "./naming";

describe("walkthrough naming", () => {
  it("defaults the walkthrough name from the uploaded file", () => {
    expect(deriveWalkthroughName({ fileName: "West Wing Level 1.pdf" })).toBe(
      "West Wing Level 1",
    );
  });

  it("falls back to an untitled name when no file name is available", () => {
    expect(deriveWalkthroughName({ fileName: "" })).toBe("Untitled walkthrough");
  });
});
