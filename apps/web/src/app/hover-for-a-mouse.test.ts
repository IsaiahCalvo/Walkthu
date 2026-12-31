import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const SRC = path.resolve(import.meta.dirname, "..");

/** These paint nothing, or stand beside a `(hover: none)` rule that shows the same to a finger. */
const HARMLESS = [
  "::-webkit-search-cancel-button",
  ".column-resize-handle",
  '[data-tone="accent"]',
  "[data-menu-glide-ready]",
  ".home-sort-control__button",
  ".stamp-card__own",
];

/** Selectors with `:hover` that no `@media (hover: hover)` stands round. */
function openHovers(css: string): string[] {
  const found: string[] = [];
  const around: string[] = [];
  for (const [, head, sign] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{};]*)([{};])/g)) {
    if (sign === "}") around.pop();
    if (sign !== "{") continue;
    const text = head!.trim().replace(/\s+/g, " ");
    if (!text.startsWith("@") && text.includes(":hover") && !around.some((one) => /hover:\s*hover|pointer:\s*fine/.test(one))) found.push(text);
    around.push(text);
  }
  return found;
}

it("knows a hover for every pointer from one for a mouse", () => {
  expect(openHovers(".a:hover { color: red } .b { color: red }")).toEqual([".a:hover"]);
  expect(openHovers("@media (hover: hover) { .a:hover { color: red } }")).toEqual([]);
});

it("hover looks are for a mouse only: a finger leaves :hover behind when it lifts", () => {
  const sheets = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".css") && !file.startsWith("vendor"));
  expect(sheets.length).toBeGreaterThan(10);
  const open = sheets.flatMap((file) =>
    openHovers(readFileSync(path.join(SRC, file), "utf8"))
      .filter((rule) => !HARMLESS.some((part) => rule.includes(part)))
      .map((rule) => `${file}: ${rule}`));
  expect(open).toEqual([]);
});
