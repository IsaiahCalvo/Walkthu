// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentViewPill } from "./document-view-pill";
import { PenTypeMenu } from "./pen-type-picker";
import { OpacityPill } from "./markup-style-controls";

const flags = new Set<string>(["suite-match"]);
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

afterEach(() => {
  cleanup();
  flags.add("suite-match");
});

const css = readFileSync(join(__dirname, "markup-chrome.css"), "utf8");
const globals = readFileSync(join(__dirname, "../../app/globals.css"), "utf8");

function pillWidth(testId: string): string {
  const pill = screen.getByTestId(testId);
  return (pill as HTMLElement).style.getPropertyValue("--chrome-pill-w");
}

describe("pen menu and pills (Nightly suite-match)", () => {
  it("gives the pen pill room for Calligraphy and the menu a card-fitting class", async () => {
    render(<PenTypeMenu value="calligraphy" onPick={() => {}} />);
    await act(async () => {});
    expect(pillWidth("markup-pen-type-pill")).toBe("var(--chrome-field-w-pen)");
    fireEvent.click(screen.getByTestId("markup-pen-type-pill"));
    const menu = document.querySelector("[data-pen-type-menu]");
    expect(menu?.classList.contains("pen-types-popover--suite")).toBe(true);
  });

  it("flag off: the pen pill and menu as before", async () => {
    flags.delete("suite-match");
    render(<PenTypeMenu value="basic" onPick={() => {}} />);
    await act(async () => {});
    expect(pillWidth("markup-pen-type-pill")).toBe("var(--chrome-field-w-arrowhead)");
    fireEvent.click(screen.getByTestId("markup-pen-type-pill"));
    const menu = document.querySelector("[data-pen-type-menu]");
    expect(menu?.classList.contains("pen-types-popover--suite")).toBe(false);
  });

  it("sizes the opacity pill like Survey's", () => {
    render(<OpacityPill value={1} color="#ff0000" onChange={() => {}} />);
    expect(pillWidth("markup-opacity-pill-opacity")).toBe("var(--chrome-field-w-opacity)");
  });

  it("defines the tokens and lets the menu shrink inside its 280px card", () => {
    expect(globals).toMatch(/--chrome-field-w-pen:\s*118px/);
    expect(globals).toMatch(/--chrome-field-w-opacity:\s*80px/);
    // Survey's width.
    expect(globals).toMatch(/--chrome-field-w-style:\s*104px/);
    const block = css.slice(css.indexOf(".pen-types-popover--suite {"));
    expect(block).toMatch(/min-width:\s*0/);
    expect(css).toMatch(/\.pen-types-popover--suite \.pen-types \{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/\.pen-types-popover--suite \.pen-types__sub \{\s*white-space: normal/);
  });
});

describe("bottom pill (Nightly suite-match)", () => {
  const props = {
    documentName: "Plan",
    sheetEntries: [],
    activePageNumber: 1,
    pageCount: 3,
    zoomMode: "fit-page" as const,
    onPageNumberChange: () => {},
    onFitPage: () => {},
    onFitWidth: () => {},
    onFitHeight: () => {},
  };

  it("marks the pill phone-only, and the stylesheet hides it on a desktop screen", () => {
    const { container } = render(<DocumentViewPill {...props} phoneOnly />);
    const wrap = container.querySelector(".document-view-pill-wrap");
    expect(wrap?.getAttribute("data-phone-only")).toBe("true");
    expect(css).toMatch(
      /@media screen and \(min-device-width: 600px\) and \(min-device-height: 600px\), screen and \(not \(pointer: coarse\)\) and \(not \(hover: none\)\) and \(not \(\(any-pointer: coarse\) and \(\(max-device-aspect-ratio: 5\/9\) or \(min-device-aspect-ratio: 9\/5\)\)\)\) \{\s*\.document-view-pill-wrap\[data-phone-only="true"\] \{\s*display: none;/,
    );
  });

  it("flag off: the pill shows everywhere as before", () => {
    const { container } = render(<DocumentViewPill {...props} />);
    const wrap = container.querySelector(".document-view-pill-wrap");
    expect(wrap?.hasAttribute("data-phone-only")).toBe(false);
  });
});

describe("focus ring on an SVG mark", () => {
  // Chrome's own sheet rings an SVG on a mouse click; ours must take that off.
  it("shows for the keyboard only", () => {
    expect(globals).toMatch(/svg:focus:not\(:focus-visible\) \{\s*outline: none;/);
  });
});
