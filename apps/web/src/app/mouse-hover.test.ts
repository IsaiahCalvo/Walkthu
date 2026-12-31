import { createRequire } from "node:module";
import postcss from "postcss";
import { expect, it } from "vitest";
import config from "../../postcss.config.mjs";

// SUITE-RULES, Hover: "Never on touch". The step is Survey's own file.
it("keeps hover looks for a mouse, and leaves a rule that does more than paint", async () => {
  expect(Object.keys(config.plugins)).toContain("./postcss-mouse-hover.cjs");
  const mouseHover = createRequire(import.meta.url)("../../postcss-mouse-hover.cjs");
  const run = async (css: string) => (await postcss([mouseHover()]).process(css, { from: undefined })).css.replace(/\s+/g, "");
  expect(await run(".a:hover{color:red}")).toBe("@media(hover:hover){.a:hover{color:red}}");
  expect(await run(".a:hover .b{display:block}")).toBe(".a:hover.b{display:block}");
});
