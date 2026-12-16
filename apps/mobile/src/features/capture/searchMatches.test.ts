import { expect, it } from "vitest";
import { highlightParts, matchSteps } from "./searchMatches";

it("steps through every match in page order", () => {
  expect(matchSteps([{ pageIndex: 4, number: 2, count: 2, snippet: "" }, { pageIndex: 9, number: 5, count: 1, snippet: "" }]))
    .toEqual([{ pageIndex: 4, number: 2, k: 0 }, { pageIndex: 4, number: 2, k: 1 }, { pageIndex: 9, number: 5, k: 0 }]);
});

it("highlights each occurrence with the search's own case and whole-word rules", () => {
  expect(highlightParts("Office and office", "office", false, false).filter(p => p.hit).map(p => p.text)).toEqual(["Office", "office"]);
  expect(highlightParts("Office and office", "office", true, false).filter(p => p.hit).map(p => p.text)).toEqual(["office"]);
  expect(highlightParts("offices and office.", "office", false, true).filter(p => p.hit)).toHaveLength(1);
  expect(highlightParts("a+b (c)", "+b (", false, false).map(p => p.text)).toEqual(["a", "+b (", "c)"]);
  expect(highlightParts("plain", "", false, false)).toEqual([{ text: "plain", hit: false }]);
});
