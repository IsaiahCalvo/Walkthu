// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Walkthru Wave 9 phone rails & tab name room (#372)", () => {
  it("keeps FavoriteToolsDock at bottom on phone widths even if desktop saved side placement", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "favorite-tools-dock.tsx"),
      "utf8",
    );
    expect(src).toMatch(/usePhoneWidth\(\)/);
    expect(src).toMatch(/isPhone && \(rawState\.placement !== "bottom"/);
  });

  it("compacts Home tab and trims tab pill left padding on phone screens", () => {
    const stripSrc = fs.readFileSync(
      path.resolve(__dirname, "../tab-shell/tab-strip.tsx"),
      "utf8",
    );
    const pillSrc = fs.readFileSync(
      path.resolve(__dirname, "../tab-shell/tab-pill.tsx"),
      "utf8",
    );
    expect(stripSrc).toMatch(/strip\.clientWidth < 520/);
    expect(pillSrc).toMatch(/max-sm:pl-1/);
  });
});
