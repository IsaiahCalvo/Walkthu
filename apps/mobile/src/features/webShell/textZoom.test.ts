import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "../..");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".tsx"));

describe("every web page in the phone app keeps its text size", () => {
  // Android sets a page's text zoom from the phone's Font size setting unless
  // the app says otherwise: words on a plan grew out of their boxes.
  const pages = files.flatMap((name) =>
    readFileSync(join(SRC, name), "utf8").split(/<WebView<object>(?=\s+(?:key|ref|source)=|\n)/).slice(1).map((rest) => [name, rest] as const));

  it("finds the pages", () => {
    expect(pages.length).toBeGreaterThanOrEqual(7);
  });

  it.each(pages)("%s", (_name, rest) => {
    expect(rest).toContain("textZoom={100}");
  });
});
