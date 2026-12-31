import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** `:has()` on a bare tag, or on nothing: the browser searches below every such element at each style pass. */
const BARE = /(?:^|[\s>+~,]|:is\(|:where\()(?:div|span|section|aside|main|ul|li|p|\*)?:has\(/;
/** `:has()` on the whole page. Home stands behind an open walk, so with 1,000 files that is 50,000 elements a time. `:has(> ...)` looks at the children alone. */
const PAGE = /(?:^|[\s,])(?:html|body|:root|#root)(?:\[[^\]]*\]|\.[\w-]+)*:has\((?!>)/;

/** What the rule paints is on screen seldom, or on a phone only, so the search seldom runs. */
const SELDOM = [
  "[data-measure-scale-chip]",
  ".stamp-card",
  ".phone-rail-face",
  ".phone-sheet-backdrop",
  "[data-toast-foot]",
  '.selection-quick-bar[data-phone="true"]',
  ".pinned-dock-shell.is-phone",
  ".props-panel:not(.props-panel--docked)",
];

const parts = (css: string) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(/[{};]/)
    .map((part) => part.trim().replace(/\s+/g, " "))
    .filter((part) => part && !part.startsWith("@"));

const wideRules = (css: string) =>
  parts(css).filter((part) => BARE.test(part) || (PAGE.test(part) && !SELDOM.some((end) => part.includes(end))));

describe("rules with :has()", () => {
  it("knows a wide one from a named one", () => {
    expect(wideRules(".head > div:has(.row) { flex: 1 }")).toHaveLength(1);
    expect(wideRules(".head :has(> .row) { flex: 1 }")).toHaveLength(1);
    expect(wideRules("#root:has(.rail) .dock { flex: 1 }")).toHaveLength(1);
    expect(wideRules("body:has([data-menu]) .bar, .bar.is-shut { flex: 1 }")).toHaveLength(1);
    expect(wideRules(".head__title:has(.row) { flex: 1 }")).toEqual([]);
    expect(wideRules(".head:not(:has(.row)) { flex: 1 }")).toEqual([]);
    expect(wideRules("body:has(> [data-menu]) .bar { flex: 1 }")).toEqual([]);
  });

  it("name the element they sit on, in every style sheet", () => {
    const sheets = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".css"));
    expect(sheets.length).toBeGreaterThan(20);
    const wide = sheets.flatMap((file) => wideRules(readFileSync(path.join(SRC, file), "utf8")).map((rule) => `${file}: ${rule}`));
    expect(wide).toEqual([]);
  });
});
