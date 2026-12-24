// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SURVEY_VIEW_TOOLS, WALKTHRU_VIEW_TOOLS } from "./view-card-layout";
import { ViewerRailActions } from "./viewer-rail-actions";
import { ZoomFitMenu } from "./zoom-fit-menu";
import { resetPageSpread } from "./page-spread";

const flags = new Set<string>(["page-grid", "dark-pages", "page-spreads", "view-strip", "suite-match"]);
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetPageSpread();
  flags.add("suite-match");
  delete document.documentElement.dataset.pageGrid;
  delete document.documentElement.dataset.darkPages;
});

const fits = { onFitPage: vi.fn(), onFitWidth: vi.fn(), onFitHeight: vi.fn() };

async function openCard() {
  render(
    <>
      <ViewerRailActions />
      <ZoomFitMenu zoomMode="fit-page" placement="floating" railOpen={false} {...fits} />
    </>,
  );
  await act(async () => {});
  fireEvent.click(screen.getByRole("button", { name: "View" }));
  await act(async () => {});
  return screen.getByRole("dialog", { name: "View" });
}

describe("calm View card (Nightly suite-match)", () => {
  it("flag off: the view-strip card as before", async () => {
    flags.delete("suite-match");
    const card = await openCard();
    expect(card.style.width).toBe("248px");
    expect(screen.getByTestId("view-card").hasAttribute("data-calm")).toBe(false);
    expect(screen.getByRole("group", { name: "Fit" }).textContent).toBe("FitPageWidthHeight");
    const dark = screen.getByRole("button", { name: "Dark pages" });
    expect(dark.textContent).toBe("");
  });

  it("flag on: a 304px card, each row its name over the chosen value, then its choices", async () => {
    const card = await openCard();
    expect(card.style.width).toBe("304px");
    const body = screen.getByTestId("view-card");
    expect(body.getAttribute("data-calm")).toBe("true");
    expect(body.querySelector(".view-card-calm__head")?.textContent).toBe("View");

    const fit = screen.getByRole("radiogroup", { name: "Fit" });
    expect(fit.className).toContain("view-card-calm__row");
    expect(fit.querySelector(".view-card-calm__value")?.textContent).toBe("Page");
    const fitCells = within(fit).getAllByRole("radio");
    expect(fitCells.map((b) => b.getAttribute("aria-label"))).toEqual(["Fit page", "Fit width", "Fit height"]);
    expect((fit.querySelector(".view-card-calm__seg") as HTMLElement).style.getPropertyValue("--cells")).toBe("3");

    const pages = screen.getByRole("radiogroup", { name: "Pages" });
    expect(pages.querySelector(".view-card-calm__value")?.textContent).toBe("Single");
    const pageCells = within(pages).getAllByRole("radio");
    expect(pageCells.map((b) => b.getAttribute("aria-label"))).toEqual(["Single", "Double", "Cover", "Grid"]);

    // Survey's pictures, not words; each one's name is its tooltip.
    for (const cell of [...fitCells, ...pageCells]) {
      expect(cell.textContent).toBe("");
      expect(cell.querySelector("svg")).not.toBeNull();
      expect(cell.getAttribute("data-tip")).toBe(cell.getAttribute("aria-label"));
      expect(cell.getAttribute("data-tip-side")).toBe("above");
    }
  });

  it("allows Across for spreads and Grid, labels horizontal Grid Rows, and skips disabled paging", async () => {
    await openCard();
    const columns = screen.getByRole("radiogroup", { name: "Columns" });
    const scroll = screen.getByRole("radiogroup", { name: "Scroll" });
    expect(within(columns).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Auto", "2", "3", "4", "5", "6"]);
    expect(columns.getAttribute("aria-disabled")).toBe("true");
    const down = within(scroll).getByRole("radio", { name: "Down" });
    const across = within(scroll).getByRole("radio", { name: "Across" });
    const paged = within(scroll).getByRole("radio", { name: "Page by page" });
    fireEvent.click(screen.getByRole("radio", { name: "Double" }));
    fireEvent.keyDown(down, { key: "ArrowRight" });
    expect(across.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(across);
    fireEvent.keyDown(across, { key: "ArrowRight" });
    expect(paged.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Grid" }));
    expect(paged).toHaveProperty("disabled", true);
    expect(down.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(across);
    const rows = screen.getByRole("radiogroup", { name: "Rows" });
    expect(rows.textContent).toContain("3 down");
    fireEvent.click(within(rows).getByRole("radio", { name: "Rows from the page count" }));
    expect(window.localStorage.getItem("walkthrough.gridColumns")).toBe("auto");
    fireEvent.keyDown(across, { key: "ArrowRight" });
    expect(down.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(down);
  });

  it("flag on: every control still works, and the card stays open", async () => {
    await openCard();
    fireEvent.click(screen.getByRole("radio", { name: "Fit width" }));
    expect(fits.onFitWidth).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: "Double" }));
    expect(screen.getByRole("radio", { name: "Double" }).getAttribute("aria-checked")).toBe("true");
    expect(
      screen.getByRole("radiogroup", { name: "Pages" }).querySelector(".view-card-calm__value")?.textContent,
    ).toBe("Double");
    expect(screen.getByRole("button", { name: "View" }).getAttribute("aria-expanded")).toBe("true");

    const dark = screen.getByRole("button", { name: "Dark pages" });
    fireEvent.click(dark);
    expect(dark.getAttribute("aria-pressed")).toBe("true");
    expect(dark.getAttribute("data-on")).toBe("true");
    expect(document.documentElement.dataset.darkPages).toBe("on");

    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    fireEvent.click(screen.getByRole("switch", { name: "Show grid" }));
    fireEvent.click(screen.getByRole("radio", { name: /Fine/ }));
    expect(document.documentElement.dataset.pageGrid).toBe("on");
  });

  it("flag on: the foot is five even cells, an icon over one word, the full name as the tooltip", async () => {
    await openCard();
    const tools = screen.getByRole("group", { name: "View tools" });
    expect(tools.className).toContain("view-card-calm__tools");
    const buttons = Array.from(tools.querySelectorAll("button"));
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Paper", "Thin PDF lines", "Page grid", "Dark pages", "Hide all marks"]);
    expect(buttons.map((b) => b.textContent)).toEqual(["Paper", "Lines", "Grid", "Dark", "Hide"]);
    expect(buttons.map((b) => b.getAttribute("data-tip"))).toEqual(["Paper", "Thin PDF lines", "Page grid", "Dark pages", "Hide all marks"]);
    for (const button of buttons) {
      expect(button.hasAttribute("title")).toBe(false);
      expect(button.className).toContain("view-card-calm__tool");
      expect(button.querySelector("svg")).not.toBeNull();
    }
  });

  it("flag on: the foot keeps Survey's order, Survey's outline moon, and centres Survey-size cells", async () => {
    await openCard();
    const labels = Array.from(
      screen.getByRole("group", { name: "View tools" }).querySelectorAll("button"),
    ).map((b) => ({ "Hide all marks": "Hide marks", "Thin PDF lines": "Thin lines" })[b.getAttribute("aria-label") ?? ""] ?? b.getAttribute("aria-label"));
    expect(labels).toEqual(SURVEY_VIEW_TOOLS.filter((name) => (WALKTHRU_VIEW_TOOLS as readonly string[]).includes(name)));

    const dark = screen.getByRole("button", { name: "Dark pages" });
    fireEvent.click(dark);
    expect(dark.querySelector("svg")?.getAttribute("fill")).toBe("none");

    const css = readFileSync(join(__dirname, "view-card.css"), "utf8");
    expect(css).toMatch(/\.view-card-calm__tools \{[^}]*justify-content: center;/);
    expect(css).toMatch(/\.view-card-calm__cell-wrap \{[^}]*flex: 0 0 calc\(\(100% - 16px\) \/ 5\);/);
    expect(css).toMatch(/\.view-card-calm__cell > svg \{[^}]*width: 18px;/);
  });
});
