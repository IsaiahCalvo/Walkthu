// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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

  it("flag on: a 320px card, each row its name over the chosen value, then its choices", async () => {
    const card = await openCard();
    expect(card.style.width).toBe("320px");
    const body = screen.getByTestId("view-card");
    expect(body.getAttribute("data-calm")).toBe("true");
    expect(body.querySelector(".view-card-calm__head")?.textContent).toBe("View");

    const fit = screen.getByRole("group", { name: "Fit" });
    expect(fit.className).toContain("view-card-calm__row");
    expect(fit.querySelector(".view-card-calm__value")?.textContent).toBe("Page");
    const fitCells = within(fit).getAllByRole("button").map((b) => b.textContent);
    expect(fitCells).toEqual(["Page", "Width", "Height"]);
    expect((fit.querySelector(".view-card-calm__seg") as HTMLElement).style.getPropertyValue("--cells")).toBe("3");

    const pages = screen.getByRole("group", { name: "Pages" });
    expect(pages.querySelector(".view-card-calm__value")?.textContent).toBe("Single");
    expect(within(pages).getAllByRole("button").map((b) => b.textContent)).toEqual(["Single", "Double", "Cover"]);
  });

  it("flag on: every control still works, and the card stays open", async () => {
    await openCard();
    fireEvent.click(screen.getByRole("button", { name: "Width" }));
    expect(fits.onFitWidth).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Double" }));
    expect(screen.getByRole("button", { name: "Double" }).getAttribute("aria-pressed")).toBe("true");
    expect(
      screen.getByRole("group", { name: "Pages" }).querySelector(".view-card-calm__value")?.textContent,
    ).toBe("Double");
    expect(screen.getByRole("button", { name: "View" }).getAttribute("aria-expanded")).toBe("true");

    const dark = screen.getByRole("button", { name: "Dark pages" });
    fireEvent.click(dark);
    expect(dark.getAttribute("aria-pressed")).toBe("true");
    expect(dark.getAttribute("data-on")).toBe("true");
    expect(document.documentElement.dataset.darkPages).toBe("on");

    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Fine/ }));
    expect(document.documentElement.dataset.pageGrid).toBe("on");
  });

  it("flag on: the foot is five even cells, an icon over one word, the full name as the tooltip", async () => {
    await openCard();
    const tools = screen.getByRole("group", { name: "View tools" });
    expect(tools.className).toContain("view-card-calm__tools");
    const buttons = Array.from(tools.querySelectorAll("button"));
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Page grid", "Dark pages"]);
    expect(buttons.map((b) => b.textContent)).toEqual(["Grid", "Dark"]);
    expect(buttons.map((b) => b.getAttribute("data-tip"))).toEqual(["Page grid", "Dark pages"]);
    for (const button of buttons) {
      expect(button.hasAttribute("title")).toBe(false);
      expect(button.className).toContain("view-card-calm__tool");
      expect(button.querySelector("svg")).not.toBeNull();
    }
  });
});
