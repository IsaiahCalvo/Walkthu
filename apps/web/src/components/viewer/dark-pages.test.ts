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

  it("shows black words on the page in soft white, while they are typed too", () => {
    const css = readFileSync(join(process.cwd(), "src/components/viewer/dark-pages.css"), "utf8");
    const style = document.createElement("style");
    // jsdom reads no @media screen block: take the rule out of it.
    style.textContent = css.match(/html\[data-dark-pages="on"\] \[data-words-on-paper\][^}]*\}/)![0];
    document.head.append(style);
    document.body.innerHTML = `
      <textarea data-mark-font data-words-on-paper style="color: rgb(0, 0, 0)"></textarea>
      <textarea data-mark-font style="color: rgb(0, 0, 0)"></textarea>`;
    applyDarkPages(true);
    const [onPaper, onFill] = [...document.querySelectorAll("textarea")].map((box) => getComputedStyle(box).color);
    expect(onPaper).toBe("rgb(230, 230, 230)");
    expect(onFill).toBe("rgb(0, 0, 0)");
    style.remove();
    document.body.innerHTML = "";
  });

  it("turns the PDF's own form boxes dark with the page", () => {
    const css = readFileSync(join(process.cwd(), "src/components/viewer/dark-pages.css"), "utf8");
    expect(css).toMatch(
      /\[data-form-fields\]\s+:is\(\.textWidgetAnnotation, \.buttonWidgetAnnotation, \.choiceWidgetAnnotation\) \{\s+filter: invert\(0\.9\) hue-rotate\(180deg\);/,
    );
  });
});
