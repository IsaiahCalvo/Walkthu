// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyPageGrid,
  loadPageGrid,
  loadPageGridSettings,
  setPageGrid,
  setPageGridSettings,
  usePageGridStep,
} from "./page-grid";

afterEach(() => {
  applyPageGrid(false);
  document.documentElement.removeAttribute("style");
  document.body.innerHTML = "";
  window.localStorage.clear();
});

describe("page grid", () => {
  it("is on or off for every page, with one spacing in PDF points", () => {
    const root = document.documentElement;
    setPageGrid(true);
    expect(root.dataset.pageGrid).toBe("on");
    expect(loadPageGrid()).toBe(true);
    setPageGridSettings({ density: "fine" });
    expect(root.style.getPropertyValue("--page-grid-base-pt")).toBe("18");
    setPageGridSettings({ density: "custom", customValue: 1, customUnit: "in" });
    expect(root.style.getPropertyValue("--page-grid-base-pt")).toBe("72");
    setPageGrid(false);
    expect(root.dataset.pageGrid).toBeUndefined();
  });

  it("moves the size saved before the mirror over, once", () => {
    window.localStorage.setItem("walkthrough.pageGrid", "wide");
    expect(loadPageGrid()).toBe(true);
    expect(loadPageGridSettings().density).toBe("wide");
    setPageGrid(false);
    expect(loadPageGrid()).toBe(false);
    window.localStorage.clear();
    window.localStorage.setItem("walkthrough.pageGrid", "huge");
    expect(loadPageGrid()).toBe(false);
  });

  it("a spacing in feet follows the page's own scale", () => {
    document.body.innerHTML = '<div class="survey-pdfjs-page-div"><i></i></div>';
    const page = document.querySelector<HTMLElement>(".survey-pdfjs-page-div")!;
    const layer = { current: document.querySelector("i") };
    setPageGridSettings({ density: "custom", customValue: 10, customUnit: "ft" });
    const { rerender } = renderHook(({ scale }) => usePageGridStep(layer, scale), {
      initialProps: { scale: { ptPerUnit: 9, unit: "ft" } as { ptPerUnit: number; unit: string } | null },
    });
    expect(page.style.getPropertyValue("--page-grid-pt")).toBe("90");
    setPageGridSettings({ density: "normal" });
    expect(page.style.getPropertyValue("--page-grid-pt")).toBe("");
    setPageGridSettings({ density: "custom", customValue: 5, customUnit: "ft" });
    expect(page.style.getPropertyValue("--page-grid-pt")).toBe("45");
    rerender({ scale: null });
    expect(page.style.getPropertyValue("--page-grid-pt")).toBe("");
  });

  it("draws its lines one screen pixel wide at every zoom on the react-pdf pages", () => {
    const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");
    const rules = css.match(/html\[data-page-grid="on"\][^{]*\{[^}]*\}/g) ?? [];
    const painted = rules.filter((rule) => rule.includes("linear-gradient"));
    expect(painted).toHaveLength(2);
    // The page box is scaled as a whole, so a bare 1px line fades out at Fit page.
    for (const rule of painted) expect(rule).not.toMatch(/\b1px, transparent/);
    expect(painted[0]).toMatch(/--page-grid-line: calc\([^;]*--survey-page-scale/);
  });
});
