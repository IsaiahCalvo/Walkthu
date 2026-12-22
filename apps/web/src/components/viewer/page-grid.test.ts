// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  PAGE_GRID_STEP_VAR,
  applyPageGrid,
  loadPageGrid,
  setPageGrid,
} from "./page-grid";

afterEach(() => {
  applyPageGrid("off");
  window.localStorage.clear();
});

describe("page grid", () => {
  it("turns the grid on with the cell size in PDF points", () => {
    applyPageGrid("fine");
    const root = document.documentElement;
    expect(root.dataset.pageGrid).toBe("on");
    expect(root.style.getPropertyValue(PAGE_GRID_STEP_VAR)).toBe("18");
    applyPageGrid("wide");
    expect(root.style.getPropertyValue(PAGE_GRID_STEP_VAR)).toBe("72");
    applyPageGrid("off");
    expect(root.dataset.pageGrid).toBeUndefined();
    expect(root.style.getPropertyValue(PAGE_GRID_STEP_VAR)).toBe("");
  });

  it("remembers the size on this device and tells listeners", () => {
    let heard: unknown = null;
    window.addEventListener("walkthrough:page-grid", (event) => {
      heard = (event as CustomEvent).detail;
    });
    expect(loadPageGrid()).toBe("off");
    setPageGrid("normal");
    expect(loadPageGrid()).toBe("normal");
    expect(heard).toBe("normal");
  });

  it("draws its lines one screen pixel wide at every zoom", () => {
    const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");
    const rules = css.match(/html\[data-page-grid="on"\][^{]*\{[^}]*\}/g) ?? [];
    const painted = rules.filter((rule) => rule.includes("linear-gradient"));
    expect(painted).toHaveLength(2);
    // The page box is scaled as a whole, so a bare 1px line fades out at Fit page.
    for (const rule of painted) expect(rule).not.toMatch(/\b1px, transparent/);
    expect(painted[0]).toMatch(/--page-grid-line: calc\([^;]*--survey-page-scale/);
  });

  it("ignores a saved value it does not know", () => {
    window.localStorage.setItem("walkthrough.pageGrid", "huge");
    expect(loadPageGrid()).toBe("off");
  });
});
