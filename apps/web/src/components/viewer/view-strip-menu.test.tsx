// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerRailActions } from "./viewer-rail-actions";
import { ViewStripRailButton } from "./view-strip-menu";

const flags = new Set<string>(["page-grid", "dark-pages"]);
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  flags.delete("view-strip");
  delete document.documentElement.dataset.pageGrid;
  delete document.documentElement.dataset.darkPages;
});

async function renderRails() {
  render(
    <>
      <div data-testid="left-rail">
        <ViewerRailActions />
      </div>
      <div data-testid="right-rail">
        <ViewStripRailButton />
      </div>
    </>,
  );
  await act(async () => {});
}

describe("View strip (Nightly view-strip)", () => {
  it("flag off: the left rail keeps Page grid and Dark pages, and there is no View button", async () => {
    await renderRails();
    expect(screen.getByRole("button", { name: "Page grid" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dark pages" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "View" })).toBeNull();
    expect(screen.getByTestId("right-rail").childElementCount).toBe(0);
  });

  it("flag on: one View button opens a row that lists the view tools", async () => {
    flags.add("view-strip");
    await renderRails();
    expect(screen.queryByRole("button", { name: "Page grid" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Dark pages" })).toBeNull();

    const view = screen.getByRole("button", { name: "View" });
    expect(view.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(view);
    const strip = screen.getByRole("toolbar", { name: "View" });
    expect(view.getAttribute("aria-expanded")).toBe("true");
    const items = Array.from(strip.querySelectorAll("[data-strip-item]")).map((el) =>
      el.getAttribute("aria-label"),
    );
    expect(items).toEqual(["Page grid", "Dark pages"]);
  });

  it("each tool in the row works as it did on the rail", async () => {
    flags.add("view-strip");
    await renderRails();
    fireEvent.click(screen.getByRole("button", { name: "View" }));

    const dark = screen.getByRole("button", { name: "Dark pages" });
    fireEvent.click(dark);
    expect(dark.getAttribute("aria-pressed")).toBe("true");
    expect(document.documentElement.dataset.darkPages).toBe("on");
    expect(window.localStorage.getItem("walkthrough.darkPages")).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Fine/ }));
    expect(document.documentElement.dataset.pageGrid).toBe("on");
    expect(window.localStorage.getItem("walkthrough.pageGrid")).toBe("fine");
    expect(screen.getByRole("button", { name: "Page grid" }).className).toContain("text-[var(--accent)]");
  });

  it("Escape closes the grid menu first, then the row; a click outside closes the row", async () => {
    flags.add("view-strip");
    await renderRails();
    const view = screen.getByRole("button", { name: "View" });
    fireEvent.click(view);
    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    expect(screen.getByRole("menu", { name: "Page grid" })).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Page grid" })).toBeNull();
    expect(view.getAttribute("aria-expanded")).toBe("true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(view.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(view);

    fireEvent.click(view);
    expect(view.getAttribute("aria-expanded")).toBe("true");
    fireEvent.pointerDown(document.body);
    expect(view.getAttribute("aria-expanded")).toBe("false");
  });

  it("arrow keys move along the row", async () => {
    flags.add("view-strip");
    await renderRails();
    fireEvent.click(screen.getByRole("button", { name: "View" }), { detail: 0 });
    const grid = screen.getByRole("button", { name: "Page grid" });
    const dark = screen.getByRole("button", { name: "Dark pages" });
    expect(document.activeElement).toBe(grid);
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    expect(document.activeElement).toBe(dark);
    fireEvent.keyDown(dark, { key: "ArrowRight" });
    expect(document.activeElement).toBe(grid);
    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(dark);
    fireEvent.keyDown(dark, { key: "Home" });
    expect(document.activeElement).toBe(grid);
  });
});

describe("View strip in a share link", () => {
  it("shows no View button and applies no saved view setting", async () => {
    flags.add("view-strip");
    window.localStorage.setItem("walkthrough.darkPages", "1");
    const { ViewerModeProvider } = await import("./viewer-mode");
    render(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <ViewStripRailButton />
      </ViewerModeProvider>,
    );
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "View" })).toBeNull();
    expect(document.documentElement.dataset.darkPages).toBeUndefined();
  });
});
