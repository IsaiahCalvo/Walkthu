// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getRightRailInset } from "./favorite-tools-dock";

describe("the pinned tools bar stands clear of a pinned Properties dock", () => {
  it("counts the dock in the right inset it measures", () => {
    const scope = document.createElement("div");
    scope.style.setProperty("--notes-rail-width", "48px");
    scope.style.setProperty("--properties-dock-width", "260px");
    document.body.appendChild(scope);
    expect(getRightRailInset(scope)).toBe(308);
    scope.style.removeProperty("--properties-dock-width");
    expect(getRightRailInset(scope)).toBe(48);
  });

  it("offsets the right and bottom bars (and their drop zones) by the dock", () => {
    const source = readFileSync(path.resolve(__dirname, "favorite-tools-dock.tsx"), "utf8");
    const rights = source.match(/right-\[calc\(var\(--notes-rail-width,48px\)[^\]]*\]/g) ?? [];
    expect(rights.length).toBe(4);
    for (const right of rights) expect(right).toContain("var(--properties-dock-width,0px)");
  });
});
