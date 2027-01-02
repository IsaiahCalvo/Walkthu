import { expect, it } from "vitest";
import { readGlobalsCss } from "../../../test/globals-css";

// Walkthru #1094: in a window as narrow as a phone (320 or 360 wide), the
// Settings side menu kept its 200px column and squeezed each section into one
// word per line. KAL-1088: the sections stay down the left there too, as a slim
// rail with the icon over its words, and the page beside it makes do with less.
const css = readGlobalsCss();

it("keeps the sections down the left in a narrow window, and makes room beside them", () => {
  expect(css).toContain('@import "../vendor/survey-home/settingsRail.css";');
  expect(css).not.toMatch(/settings-tabs-fade|Settings navigation/);
  const narrow = css.slice(css.indexOf("Beside the slim rail (settingsRail.css)"));
  expect(narrow).toMatch(/^[^@]*@media \(max-width: 640px\) \{\s*\[aria-labelledby="settings-dialog-title"\] \[data-surface="settings"\] \{\s*padding-inline: 14px;/);
  // A linked file's name takes the line, and how often it saves goes under it.
  expect(narrow).toMatch(/\[data-save-back\] > :nth-child\(2\) \{\s*flex-basis: calc\(100% - 32px\);/);
});

it("shows every pick of a row on the smallest phones", () => {
  expect(css).toMatch(/@media \(max-width: 359px\) \{\s*\[data-surface="settings"\] \[data-pref-row\] \[role="radiogroup"\] \{\s*width: 100%;/);
});
