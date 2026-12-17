// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Survey bans ALL CAPS labels (docs/DESIGN-GUIDE.md: "Section heads are 12px
// 600 --text-3"; tests/noTrackedCapitals.test.mjs). So does Walkthru's viewer
// (KAL-945 m6). Home is another thread's for now and is checked when it lands.
const root = path.resolve(__dirname, "viewer");
const files: string[] = [];
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(tsx?|css)$/.test(name) && !/\.test\./.test(name)) files.push(full);
  }
};
walk(root);

describe("no tracked capitals in the viewer (m6)", () => {
  it("never sets a label in uppercase", () => {
    const offenders = files.filter((file) => {
      const text = readFileSync(file, "utf8");
      return /\buppercase\b/.test(text) || /text-transform:\s*uppercase/.test(text);
    });
    expect(offenders.map((file) => path.relative(root, file))).toEqual([]);
  });
});
