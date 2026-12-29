import { describe, expect, it } from "vitest";
import { exportBaseName, parsePageList } from "./export-choice";

describe("Export PDF's choices (KAL-1001)", () => {
  it("names a file with marks X-annotated, one with none X, and a pick of pages after its pages", () => {
    expect(exportBaseName("Level 2")).toBe("Level 2-annotated");
    expect(exportBaseName("Level 2.pdf", undefined, true)).toBe("Level 2");
    expect(exportBaseName("Level 2.pdf", { marks: "plain", pages: null })).toBe("Level 2");
    expect(exportBaseName("Level 2", { marks: "annotated", pages: [3] })).toBe("Level 2-annotated-p3");
    expect(exportBaseName("Level 2", { marks: "plain", pages: [2, 3, 7] })).toBe("Level 2-p2-7");
  });

  it("reads pages and ranges in page order, once each", () => {
    expect(parsePageList("9-7, 1, 3 1", 9)).toEqual({ pages: [1, 3, 7, 8, 9] });
    expect(parsePageList("2-", 9)).toEqual({ error: '"2-" is not a page or a range like 2-5.' });
    expect(parsePageList("8-12", 9)).toEqual({ error: "This PDF has pages 1 to 9." });
  });
});
