import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

it("gives the tools a row of their own in a window too narrow for one bar", () => {
  const css = readFileSync(join(__dirname, "viewer-room.css"), "utf8");
  const block = css.slice(css.indexOf("@media (max-width: 540px)"));
  expect(block).toMatch(/\.viewer-toolbar-grid > \.viewer-tool-row-scroller \{\s*grid-area: 2 \/ 1/);
});
