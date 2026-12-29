// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyDarkPages, loadDarkPages, setDarkPages } from "./dark-pages";

afterEach(() => {
  applyDarkPages(false);
  window.localStorage.clear();
});

describe("dark pages", () => {
  it("marks the page so only drawings invert", () => {
    applyDarkPages(true);
    expect(document.documentElement.dataset.darkPages).toBe("on");
    applyDarkPages(false);
    expect(document.documentElement.dataset.darkPages).toBeUndefined();
  });

  it("remembers the choice on this device and tells listeners", () => {
    let heard: unknown = null;
    window.addEventListener("walkthrough:dark-pages", (event) => {
      heard = (event as CustomEvent).detail;
    });
    expect(loadDarkPages()).toBe(false);
    setDarkPages(true);
    expect(loadDarkPages()).toBe(true);
    expect(heard).toBe(true);
  });

  it("turns the PDF's own form boxes dark with the page", () => {
    const css = readFileSync(join(process.cwd(), "src/components/viewer/dark-pages.css"), "utf8");
    expect(css).toMatch(
      /\[data-form-fields\]\s+:is\(\.textWidgetAnnotation, \.buttonWidgetAnnotation, \.choiceWidgetAnnotation\) \{\s+filter: invert\(0\.9\) hue-rotate\(180deg\);/,
    );
  });
});
