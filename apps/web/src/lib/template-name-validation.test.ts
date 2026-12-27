import { describe, expect, it } from "vitest";
import { freeCategoryName } from "./template-name-validation";

describe("freeCategoryName", () => {
  it("keeps a free name and numbers copies of a taken one, whatever the case", () => {
    const taken = new Set(["camera"]);
    expect(freeCategoryName("Door", taken)).toBe("Door");
    expect(freeCategoryName("Camera", taken)).toBe("Camera copy");
    expect(freeCategoryName("CAMERA", taken)).toBe("CAMERA copy 2");
    expect(freeCategoryName("Camera", taken)).toBe("Camera copy 3");
  });
});
