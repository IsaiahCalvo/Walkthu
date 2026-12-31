import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// A phone shows a project's team in a window. Turned sideways the page kept
// the team's empty column, and the files stopped short of the card's edge.
it("gives the files the whole width when the page has no Team column", () => {
  const css = readFileSync(join(__dirname, "project-page.css"), "utf8");
  expect(css).toMatch(/\.project-page__body:not\(:has\(> \.project-page-team\)\) \{ display: flex; flex-direction: column;/);
});
