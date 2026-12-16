import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// Walkthru #1094: in a window as narrow as a phone (320 or 360 wide), the
// Settings side menu kept its 200px column and squeezed each section into one
// word per line. Like Home's menu (KAL-931 P5), the sections fold into one row
// on top whenever the window is too narrow, not only on a phone screen.
const source = readFileSync(join(__dirname, "settings-view.tsx"), "utf8");

it("folds the Settings side menu into a top row in a narrow window", () => {
  expect(source).toContain("compact:grid-cols-1");
  expect(source).toContain("compact:grid-rows-[auto_minmax(0,1fr)]");
  expect(source).toContain("compact:flex compact:overflow-x-auto");
  expect(source).toContain("compact:border-b compact:border-r-0");
  expect(source).not.toContain("phone:grid-cols-1");
});
