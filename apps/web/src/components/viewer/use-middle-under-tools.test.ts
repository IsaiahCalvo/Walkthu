// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMiddleUnderTools } from "./use-middle-under-tools";

describe("the settings row stands under the tool icons", () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("follows the Text button, wherever the tools were put and however far they are scrolled", () => {
    document.body.innerHTML =
      '<div data-testid="viewer-toolbar"><div class="viewer-tool-row-scroller"><button aria-label="Text"></button></div></div><div id="row"></div>';
    const text = document.querySelector("button")!;
    const scroller = document.querySelector<HTMLElement>(".viewer-tool-row-scroller")!;
    const row = document.querySelector<HTMLElement>("#row")!;
    let left = 706;
    text.getBoundingClientRect = () => ({ left, width: 28 }) as DOMRect;
    const hook = renderHook(({ at }) => useMiddleUnderTools(row, at), { initialProps: { at: 443 as number | null } });
    expect(row.style.getPropertyValue("--tools-middle")).toBe("720px");
    left = 479;
    scroller.scrollLeft = 20;
    hook.rerender({ at: 236 });
    expect(row.style.getPropertyValue("--tools-middle")).toBe("513px");
  });

  it("holds the settings with two spacers, one longer by how far off that middle is", () => {
    const css = readFileSync(path.join(__dirname, "markup-chrome.css"), "utf8");
    expect(css).toMatch(/\.viewer-settings-row::after \{\s*content: "";\s*flex: 1 1 max\(0px, var\(--row-lean\)\);/);
    expect(css).toMatch(/\.viewer-settings-row::after \{\s*flex-basis: max\(0px, calc\(-1 \* var\(--row-lean\)\)\);/);
  });
});
