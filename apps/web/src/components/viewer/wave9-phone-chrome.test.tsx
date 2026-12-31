// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Walkthru Wave 9 phone rails & tab name room (#372)", () => {
  it("compacts Home tab and starts the tab name at the tab's edge", () => {
    const stripSrc = fs.readFileSync(
      path.resolve(__dirname, "../tab-shell/tab-strip.tsx"),
      "utf8",
    );
    const pillSrc = fs.readFileSync(
      path.resolve(__dirname, "../tab-shell/tab-pill.tsx"),
      "utf8",
    );
    expect(stripSrc).toMatch(/strip\.clientWidth < 520/);
    expect(pillSrc).not.toMatch(/\bpl-\[?\d/);
  });
});
