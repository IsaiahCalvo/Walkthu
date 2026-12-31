// @vitest-environment jsdom
// KAL-948 review: the one-row phone header overlapped itself at 320 to 390px
// (the page arrows over Undo, "View only" and the recording controls over
// the pages). Recording moved to the dock; the header now follows Survey's
// narrow-width rules (MobilePdfViewerChrome.jsx MobilePdfViewerHeader,
// mobilePdfViewer.css): the pages take a second row only when they have no
// room between the two sides, a one-page plan drops its disabled arrows
// below 354px, and "View only" is a compact badge.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { pagesNeedOwnRow, usePhoneHeaderFit } from "./use-phone-header-fit";

afterEach(() => cleanup());

// Walkthru's page cluster on Survey's numbers: two 44px arrows round a 93px
// pill; Undo and Redo are 44px each; the "View only" badge about 80px.
const PAGES = 44 + 93 + 44;
const HISTORY = 88;

describe("pagesNeedOwnRow (Survey's data-wrap-pages sum)", () => {
  it("keeps one row from 360px up with Undo and Redo, and wraps at 320px", () => {
    for (const width of [360, 375, 390, 430]) {
      expect(pagesNeedOwnRow({ available: width, left: 0, middle: PAGES, right: HISTORY })).toBe(false);
    }
    expect(pagesNeedOwnRow({ available: 320, left: 0, middle: PAGES, right: HISTORY })).toBe(true);
  });

  it("keeps a one-page plan on one row at 320px, its arrows gone", () => {
    expect(pagesNeedOwnRow({ available: 320, left: 0, middle: 93, right: HISTORY })).toBe(false);
  });

  it("keeps View only on one row from 360px, and its lock alone at 320px", () => {
    expect(pagesNeedOwnRow({ available: 360, left: 80, middle: PAGES, right: 0 })).toBe(false);
    expect(pagesNeedOwnRow({ available: 320, left: 28 + 8, middle: PAGES, right: 0 })).toBe(false);
  });

  it("ignores sub-pixel rounding", () => {
    expect(pagesNeedOwnRow({ available: 356.6, left: 0, middle: 181, right: 88 })).toBe(false);
  });
});

describe("usePhoneHeaderFit", () => {
  function size(element: Element, width: number) {
    (element as HTMLElement).getBoundingClientRect = () => ({ width } as DOMRect);
  }

  function Header({ enabled, onGrid }: { enabled: boolean; onGrid: (grid: HTMLDivElement) => void }) {
    const [grid, setGrid] = useState<HTMLDivElement | null>(null);
    usePhoneHeaderFit(grid, enabled);
    return (
      <div
        ref={(node) => {
          if (node && node !== grid) {
            Object.defineProperty(node, "clientWidth", { configurable: true, value: 320 });
            size(node.querySelector('[data-testid="viewer-top-bar"]')!, 0);
            size(node.querySelector('[data-testid="phone-header-pages"]')!, PAGES);
            size(node.querySelector(".viewer-toolbar-history")!, HISTORY);
            onGrid(node);
            setGrid(node);
          }
        }}
      >
        <div className="viewer-toolbar-history" />
        <div data-testid="phone-header-pages" />
        <div data-testid="viewer-top-bar" />
      </div>
    );
  }

  it("marks the grid when the pages need their own row, and clears it when turned off", async () => {
    let grid: HTMLDivElement | null = null;
    const { rerender } = render(<Header enabled onGrid={(node) => (grid = node)} />);
    await act(async () => {});
    expect(grid!.hasAttribute("data-wrap-pages")).toBe(true);
    Object.defineProperty(grid!, "clientWidth", { configurable: true, value: 390 });
    rerender(<Header enabled={false} onGrid={() => {}} />);
    await act(async () => {});
    expect(grid!.hasAttribute("data-wrap-pages")).toBe(false);
    rerender(<Header enabled onGrid={() => {}} />);
    await act(async () => {});
    expect(grid!.hasAttribute("data-wrap-pages")).toBe(false);
  });
});

describe("the narrow-width rules (markup-chrome.css)", () => {
  const css = readFileSync(join(__dirname, "markup-chrome.css"), "utf8");
  const scoped = (selector: string) =>
    new RegExp(`\\.viewer-toolbar-bar\\[data-tools-in-rail\\]\\[data-tools-in-rail\\] ${selector} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("has Survey's gapless row: no column gap, no side padding (the camera's side is .app-viewport's)", () => {
    expect(css).toMatch(/\[data-tools-in-rail\]\[data-tools-in-rail\] \.viewer-toolbar-grid \{\s*column-gap: 0;\s*padding-left: 0;\s*padding-right: 0;/);
    expect(scoped("\\.phone-header-pages")).toMatch(/gap: 0;\s*margin-right: 0;/);
  });

  it("puts the pages on a second row, centred, when they don't fit", () => {
    expect(scoped("\\.viewer-toolbar-grid\\[data-wrap-pages\\]")).toMatch(/grid-template-rows: 48px 48px;/);
    expect(scoped('\\.viewer-toolbar-grid\\[data-wrap-pages\\] \\[data-testid="phone-header-pages"\\]'))
      .toMatch(/grid-column: 1 \/ -1;\s*grid-row: 2;\s*justify-self: center;/);
  });

  it("hides a one-page plan's disabled arrows below 354px, as Survey", () => {
    const at = css.indexOf("and (max-width: 353px)");
    expect(at).toBeGreaterThan(0);
    const block = css.slice(at, css.indexOf("\n}\n", at));
    expect(block).toMatch(/\.phone-header-pages:not\(:has\(\.phone-header-pages__nav:enabled\)\) \.phone-header-pages__nav \{\s*display: none;/);
  });

  it("draws View only as a 28px badge, and keeps only its lock below 360px", () => {
    expect(scoped('\\[data-testid="viewer-readonly-banner"\\]')).toMatch(/height: 28px;/);
    const at = css.indexOf("and (max-width: 359px)");
    expect(at).toBeGreaterThan(0);
    const block = css.slice(at, css.indexOf("\n}\n", at));
    expect(block).toMatch(/\[data-readonly-word\] \{[^}]*clip-path: inset\(50%\);/);
  });
});
