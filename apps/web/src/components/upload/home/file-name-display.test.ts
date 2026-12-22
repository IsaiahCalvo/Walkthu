import { describe, expect, it } from "vitest";
import { splitFileNameLines, splitFileNameMiddle } from "./file-name-display";

// Survey issue 2709: a long name takes a second line on a phone.
describe("splitFileNameLines", () => {
  it("splits where the middle cut does and leaves the space on the first line", () => {
    const siblings = ["Camden E-101 First Floor.pdf", "Camden E-102 Second Floor.pdf", "Hall - A01 Cover.pdf"];
    for (const name of [...siblings, "plan.pdf", ""]) {
      const { head, tail } = splitFileNameLines(name, siblings);
      expect(head + tail).toBe(name);
      expect(tail).toBe(splitFileNameMiddle(name, siblings).tail.trimStart());
    }
  });
});
