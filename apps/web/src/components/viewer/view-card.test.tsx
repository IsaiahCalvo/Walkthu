// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerRailActions } from "./viewer-rail-actions";
import { ZoomFitMenu } from "./zoom-fit-menu";
import { resetPageSpread } from "./page-spread";

const flags = new Set<string>(["page-grid", "dark-pages", "page-spreads"]);
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetPageSpread();
  flags.delete("view-strip");
  delete document.documentElement.dataset.pageGrid;
  delete document.documentElement.dataset.darkPages;
});

const fits = { onFitPage: vi.fn(), onFitWidth: vi.fn(), onFitHeight: vi.fn() };

async function openView() {
  fireEvent.click(screen.getByRole("button", { name: "View" }));
  // The view tool hooks read their flags a tick after mounting.
  await act(async () => {});
}

async function renderRails() {
  render(
    <>
      <div data-testid="left-rail">
        <ViewerRailActions />
      </div>
      <ZoomFitMenu zoomMode="fit-page" placement="floating" railOpen={false} {...fits} />
    </>,
  );
  await act(async () => {});
}

describe("Page fit View card (Nightly view-strip)", () => {
  it("flag off: Page fit opens the plain fit list; the left rail keeps the view tools", async () => {
    await renderRails();
    expect(screen.getByTestId("left-rail").querySelector("[aria-label='Page grid']")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fit options" }));
    expect(screen.getByRole("button", { name: /Fit Width/ })).toBeTruthy();
    expect(screen.queryByTestId("view-card")).toBeNull();
  });

  it("flag on: Page fit opens one View card with Fit, Pages and the view tools", async () => {
    flags.add("view-strip");
    await renderRails();
    expect(screen.getByTestId("left-rail").querySelector("[aria-label='Page grid']")).toBeNull();

    const view = screen.getByRole("button", { name: "View" });
    await openView();
    const card = screen.getByRole("dialog", { name: "View" });
    expect(card.textContent).toContain("Fit");
    expect(screen.getByRole("group", { name: "Fit" }).textContent).toBe("FitPageWidthHeight");
    expect(screen.getByRole("group", { name: "Pages" }).textContent).toBe("PagesSingleDoubleCover");
    const tools = Array.from(screen.getByRole("group", { name: "View tools" }).querySelectorAll("button[aria-label]")).map(
      (el) => el.getAttribute("aria-label"),
    );
    expect(tools).toEqual(["Page grid", "Dark pages"]);

    // A word button keeps the card open.
    fireEvent.click(screen.getByRole("button", { name: "Width" }));
    expect(fits.onFitWidth).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Double" }));
    expect(screen.getByRole("button", { name: "Double" }).getAttribute("aria-pressed")).toBe("true");
    expect(view.getAttribute("aria-expanded")).toBe("true");
  });

  it("each tool in the card works as it did on the rail", async () => {
    flags.add("view-strip");
    await renderRails();
    await openView();

    const dark = screen.getByRole("button", { name: "Dark pages" });
    fireEvent.click(dark);
    expect(dark.getAttribute("aria-pressed")).toBe("true");
    expect(document.documentElement.dataset.darkPages).toBe("on");
    expect(window.localStorage.getItem("walkthrough.darkPages")).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    fireEvent.click(screen.getByRole("switch", { name: "Show grid" }));
    fireEvent.click(screen.getByRole("radio", { name: /Fine/ }));
    expect(document.documentElement.dataset.pageGrid).toBe("on");
    expect(document.documentElement.style.getPropertyValue("--page-grid-base-pt")).toBe("18");
  });

  it("Escape closes the grid menu first, then the card; a click outside closes the card", async () => {
    flags.add("view-strip");
    await renderRails();
    const view = screen.getByRole("button", { name: "View" });
    await openView();
    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    expect(screen.getByRole("dialog", { name: "Page grid" })).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Page grid" })).toBeNull();
    expect(view.getAttribute("aria-expanded")).toBe("true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(view.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(view);

    fireEvent.click(view);
    expect(view.getAttribute("aria-expanded")).toBe("true");
    fireEvent.pointerDown(document.body);
    expect(view.getAttribute("aria-expanded")).toBe("false");
  });

  it("a share link keeps the plain fit list", async () => {
    flags.add("view-strip");
    const { ViewerModeProvider } = await import("./viewer-mode");
    render(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <ZoomFitMenu zoomMode="fit-page" placement="floating" railOpen={false} {...fits} />
      </ViewerModeProvider>,
    );
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "View" })).toBeNull();
    expect(screen.getByRole("button", { name: "Fit options" })).toBeTruthy();
  });
});
