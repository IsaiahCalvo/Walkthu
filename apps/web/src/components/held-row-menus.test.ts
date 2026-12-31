import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// An iPad never sends a right click for a held finger. A row whose menu opens
// by a right click carries data-held-menu (Survey's heldRowMenu.js), or has a
// hold of its own.
const OWN_HOLD: Record<string, string> = {
  "tab-shell/tab-pill.tsx": "held-tab.ts",
  "upload/home/walkthrough-card.tsx": "useTouchLongPress",
  "viewer/floor-rail-sheets-panel.tsx": "a hold lifts the page; its menu has a button",
  "viewer/stroke-layer/stroke-layer.tsx": "the page's own long press",
  "viewer/pdf-imported-annotation-overlay.tsx": "the page's own long press",
  "viewer/selection/poly-vertex-handles.tsx": "a corner has a long press of its own",
};
const root = import.meta.dirname;
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : /(?<!\.test)\.tsx$/.test(name) ? [path] : [];
});

test("every row with a right-click menu opens it for a held finger too", () => {
  const missing: string[] = [];
  for (const file of files(root)) {
    const name = file.slice(root.length + 1);
    if (OWN_HOLD[name]) continue;
    const text = readFileSync(file, "utf8");
    for (const at of text.matchAll(/\bonContextMenu(?:=\{|: )(?!\(event\) => event\.preventDefault\(\)\})/g)) {
      if (!/data-held-menu/.test(text.slice(Math.max(0, at.index - 420), at.index))) {
        missing.push(`${name}:${text.slice(0, at.index).split("\n").length}`);
      }
    }
  }
  expect(missing).toEqual([]);
});

test("Survey's side panels keep their held rows after a copy", () => {
  const panels = join(root, "../vendor/survey-viewer/src/sidebar");
  for (const name of ["BookmarksPanel.jsx", "LayersPanel.jsx"]) {
    expect(readFileSync(join(panels, name), "utf8"), name).toContain("data-held-menu=");
  }
});
