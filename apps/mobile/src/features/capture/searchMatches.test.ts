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

it("matches whole words without lookbehind or Unicode property escapes (Hermes)", async () => {
  const { readFileSync } = await import("node:fs");
  const { dirname, join } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "searchMatches.ts"), "utf8");
  expect(source).not.toMatch(/\(\?<[!=]/);
  expect(source).not.toMatch(/\\\\?p\{/);
  expect(highlightParts("Riser riser-2 Rísers río", "ri", false, true).filter(part => part.hit)).toEqual([]);
  expect(highlightParts("Río río_ río", "río", false, true)).toEqual([
    { text: "Río", hit: true }, { text: " río_ ", hit: false }, { text: "río", hit: true }]);
  expect(highlightParts("見る見", "見", true, true).filter(part => part.hit)).toEqual([]);
});
