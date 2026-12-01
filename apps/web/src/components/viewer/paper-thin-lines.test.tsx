// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PAPER_NONE,
  PAPER_OVERLAY_GROUPS,
  PAPER_OVERLAY_KINDS,
  paperOverlayVars,
  setPaperOverlay,
} from "./paper-overlays";
import {
  THIN_LINES_DEFS_ID,
  THIN_LINES_KEY,
  loadThinLines,
  normalizeThinLines,
  setThinLines,
  thinLinesFilterMarkup,
} from "./thin-lines";
import { ViewToolButtons } from "./view-strip-menu";

const flags = new Set<string>(["suite-match"]);
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

afterEach(() => {
  cleanup();
  act(() => {
    setPaperOverlay(PAPER_NONE);
    setThinLines("off");
  });
  window.localStorage.clear();
  document.getElementById(THIN_LINES_DEFS_ID)?.remove();
  flags.add("suite-match");
});

describe("Paper (Nightly suite-match, Survey's paper overlays)", () => {
  it("has Survey's 23 papers in its three groups", () => {
    expect(PAPER_OVERLAY_GROUPS.map((g) => g.label)).toEqual(["Notetaking", "Grids and graphs", "Music"]);
    expect(PAPER_OVERLAY_KINDS).toHaveLength(23);
    expect(PAPER_OVERLAY_KINDS[0]).toMatchObject({ id: PAPER_NONE, label: "Blank page" });
  });

  it("a pick sets the paper on the root, and Blank page takes it off", () => {
    const root = document.documentElement;
    setPaperOverlay("graph-quarter-in");
    expect(root.getAttribute("data-paper-overlay")).toBe("graph-quarter-in");
    expect(root.style.getPropertyValue("--paper-1-img")).toMatch(/^url\("data:image\/svg\+xml,/);
    // A quarter-inch square, four to a major line: a 72pt tile.
    expect(root.style.getPropertyValue("--paper-1-w")).toBe("72");
    expect(root.style.getPropertyValue("--paper-2-img")).toBe("none");
    setPaperOverlay(PAPER_NONE);
    expect(root.hasAttribute("data-paper-overlay")).toBe(false);
    expect(root.style.getPropertyValue("--paper-1-img")).toBe("");
  });

  it("a margin line sits half way across in Gregg ruled", () => {
    const vars = paperOverlayVars("gregg");
    expect(vars["--paper-2-xp"]).toBe("50");
    expect(vars["--paper-2-hp"]).toBe("100");
  });

  it("each page gets a paper layer above the picture, scaled by the page, never printed", () => {
    const css = readFileSync(join(__dirname, "paper-overlays.css"), "utf8");
    expect(css).toMatch(/html\[data-paper-overlay\] \[data-pdf-page-paper\] \{\s*display: block;/);
    expect(css).toMatch(/@media print \{\s*html\[data-paper-overlay\] \[data-pdf-page-paper\] \{\s*display: none;/);
    const page = readFileSync(join(__dirname, "pdf-base-scale-page.tsx"), "utf8");
    expect(page).toMatch(/data-pdf-page-paper[\s\S]*"--page-paper-px-per-pt": outerWidth \/ originalSize\.width/);
    expect(page.indexOf("data-pdf-page-paper")).toBeLessThan(page.indexOf("data-pdf-page-grid\n"));
  });

  it("the View card's Paper button opens the swatches and picks one", async () => {
    render(<ViewToolButtons calm />);
    await act(async () => {});
    const button = screen.getByRole("button", { name: "Paper" });
    expect(button.textContent).toBe("Paper");
    fireEvent.click(button);
    const card = screen.getByRole("dialog", { name: "Paper" });
    expect(within(card).getAllByRole("radio")).toHaveLength(23);
    fireEvent.click(within(card).getByRole("radio", { name: "Engineering grid" }));
    expect(document.documentElement.getAttribute("data-paper-overlay")).toBe("engineering");
    expect(within(card).getByRole("radio", { name: "Engineering grid" }).getAttribute("aria-checked")).toBe("true");
    expect(button.getAttribute("data-on")).toBe("true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Paper" })).toBeNull();
  });
});

describe("Thin PDF lines (Nightly suite-match, Survey's thin lines)", () => {
  it("writes Survey's erode filters in device pixels", () => {
    const one = thinLinesFilterMarkup(1);
    expect(one).toContain('id="walkthrough-thin-lines-thin"');
    expect(one).toContain('id="walkthrough-thin-lines-medium"');
    expect(one).toContain('id="walkthrough-thin-lines-thick"');
    expect(one).toContain('operator="erode" radius="1"');
    expect(thinLinesFilterMarkup(2)).toContain('radius="0.5"');
    expect(normalizeThinLines("loud")).toBe("off");
  });

  it("a pick is saved on this device and puts the filters in the page", () => {
    setThinLines("medium");
    expect(window.localStorage.getItem(THIN_LINES_KEY)).toBe("medium");
    expect(loadThinLines()).toBe("medium");
    expect(document.documentElement.getAttribute("data-thin-lines")).toBe("medium");
    expect(document.getElementById(THIN_LINES_DEFS_ID)?.innerHTML).toContain("feMorphology");
    setThinLines("off");
    expect(document.documentElement.hasAttribute("data-thin-lines")).toBe(false);
  });

  it("filters only the page pictures, erode before Dark pages' invert", () => {
    const css = readFileSync(join(__dirname, "thin-lines.css"), "utf8");
    expect(css).toMatch(/html\[data-thin-lines="thin"\] :is\(\[data-pdf-base-raster\] canvas, \[data-pdf-sharp-page-bitmap\], \[data-pdf-high-fidelity-tile\], img\[data-pdf-page-preview\]\) \{\s*filter: url\(#walkthrough-thin-lines-thin\);/);
    expect(css).toMatch(/\[data-dark-pages="on"\][^{]*\{\s*filter: url\(#walkthrough-thin-lines-medium\) invert\(0\.9\) hue-rotate\(180deg\);/);
    expect(css).not.toMatch(/stroke-layer|data-pin/);
  });

  it("the View card's Thin lines button picks a level", async () => {
    render(<ViewToolButtons calm />);
    await act(async () => {});
    const button = screen.getByRole("button", { name: "Thin PDF lines" });
    expect(button.textContent).toBe("Lines");
    fireEvent.click(button);
    const card = screen.getByRole("dialog", { name: "Thin PDF lines" });
    expect(within(card).getAllByRole("radio").map((r) => r.textContent?.replace("✓", ""))).toEqual(["Off", "Thin", "Medium", "Thick"]);
    fireEvent.click(within(card).getByRole("radio", { name: "Thick" }));
    expect(document.documentElement.getAttribute("data-thin-lines")).toBe("thick");
    expect(button.getAttribute("data-on")).toBe("true");
  });

  it("flag off: neither button", async () => {
    flags.delete("suite-match");
    render(<ViewToolButtons calm />);
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Paper" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Thin PDF lines" })).toBeNull();
  });
});
