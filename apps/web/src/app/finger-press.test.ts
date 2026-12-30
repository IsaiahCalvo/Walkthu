import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const WEB = path.resolve(__dirname, "../..");
const load = createRequire(path.join(WEB, "package.json"));
const postcss = load("postcss");
const fingerPress = load("./postcss-finger-press.cjs");
const run = async (css: string): Promise<string> => (await postcss([fingerPress()]).process(css, { from: undefined })).css;

// KAL-1018: a finger's press shows as it lands, not when it lifts.
describe("the finger press style step", () => {
  it("makes every pressed look answer to the finger mark too", async () => {
    expect(await run(".a:active{color:red}")).toBe(".a:is(:active, [data-press]){color:red}");
  });

  it("leaves class names as written", async () => {
    expect(await run(".active\\:bg:active{color:red}")).toBe(".active\\:bg:is(:active, [data-press]){color:red}");
    expect(await run(".is-active{color:red}")).toBe(".is-active{color:red}");
  });

  it("runs in the build, after Tailwind, and the page sets the mark", () => {
    const config = readFileSync(path.join(WEB, "postcss.config.mjs"), "utf8");
    expect(config.indexOf("postcss-finger-press")).toBeGreaterThan(config.indexOf("@tailwindcss/postcss"));
    expect(readFileSync(path.join(WEB, "src/components/tooltip-host.tsx"), "utf8")).toContain("installFingerPress(document)");
  });
});
