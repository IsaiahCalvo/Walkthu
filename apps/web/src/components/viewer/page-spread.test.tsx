// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PageOrderDisplayProvider,
  pageOrderStyle,
  usePageOrderDisplay,
} from "./page-order-display";
import {
  autoGridColumns,
  getGridColumns,
  getPageScroll,
  getPageSpread,
  gridColumnCount,
  normalizeGridColumns,
  pageLayoutClass,
  resetPageSpread,
  setGridColumns,
  setPageScroll,
  setPageSpread,
} from "./page-spread";
import { ZoomFitMenu } from "./zoom-fit-menu";

const flags = new Set(["page-spreads"]);
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetPageSpread();
  flags.add("page-spreads");
  flags.delete("suite-match");
});

function Probe({ keys }: { keys: string[] }) {
  const display = usePageOrderDisplay();
  return (
    <div data-testid="probe" data-spread={display.spread} data-scroll={display.scroll}>
      {keys.map((key) => (
        <span key={key} data-key={key} data-style={JSON.stringify(pageOrderStyle(display, key))} />
      ))}
    </div>
  );
}

function renderProbe(activePageKey?: string) {
  const keys = ["f:0", "f:1", "f:2"];
  render(
    <PageOrderDisplayProvider activePageKey={activePageKey} visibleKeys={keys} hiddenKeys={new Set()} enabled={false} order={[]}>
      <Probe keys={keys} />
    </PageOrderDisplayProvider>,
  );
  const style = (key: string) =>
    JSON.parse(document.querySelector(`[data-key="${key}"]`)!.getAttribute("data-style")!);
  return { style };
}

describe("page view", () => {
  it("is Single without the flag", () => {
    flags.clear();
    setPageSpread("double");
    expect(getPageSpread()).toBe("single");
  });

  it("keeps the natural layout in Single", () => {
    const { style } = renderProbe();
    expect(screen.getByTestId("probe").dataset.spread).toBe("single");
    expect(style("f:0")).toEqual({});
  });

  it("lays every page in one list for Double, and puts the cover alone on the right", () => {
    const { style } = renderProbe();
    act(() => setPageSpread("double"));
    expect(screen.getByTestId("probe").dataset.spread).toBe("double");
    expect(style("f:0")).toEqual({ order: 0 });
    expect(style("f:2")).toEqual({ order: 2 });
    act(() => setPageSpread("cover"));
    expect(style("f:0")).toEqual({ order: 0, gridColumnStart: 2 });
    expect(style("f:1")).toEqual({ order: 1 });
    expect(window.localStorage.getItem("walkthrough.pageSpread")).toBe("cover");
  });

  it("is picked from the fit menu", async () => {
    render(
      <ZoomFitMenu
        zoomMode="fit-page"
        placement="floating"
        railOpen={false}
        onFitPage={() => {}}
        onFitWidth={() => {}}
        onFitHeight={() => {}}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: "Fit options" }));
    fireEvent.click(screen.getByRole("button", { name: "Double" }));
    expect(getPageSpread()).toBe("double");
    fireEvent.click(screen.getByRole("button", { name: "Fit options" }));
    expect(screen.getByRole("button", { name: "Double" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("Grid, Columns and Scroll (Nightly suite-match)", () => {
  it("are Single, 3 and Down without suite-match", () => {
    setPageSpread("grid");
    setGridColumns(5);
    setPageScroll("across");
    resetPageSpread();
    expect(getPageSpread()).toBe("single");
    expect(getGridColumns()).toBe(3);
    expect(getPageScroll()).toBe("down");
  });

  it("keep the choices on this device with suite-match", () => {
    flags.add("suite-match");
    setPageSpread("grid");
    setGridColumns(5);
    setPageScroll("across");
    resetPageSpread();
    expect(getPageSpread()).toBe("grid");
    expect(getGridColumns()).toBe(5);
    expect(getPageScroll()).toBe("across");
    expect(normalizeGridColumns("9")).toBe(3);
    expect(normalizeGridColumns("auto")).toBe("auto");
  });

  it("Auto takes the column count from the page count", () => {
    expect(autoGridColumns(0)).toBe(1);
    expect(autoGridColumns(4)).toBe(2);
    expect(autoGridColumns(10)).toBe(4);
    expect(gridColumnCount("auto", 30)).toBe(6);
    expect(gridColumnCount(2, 30)).toBe(2);
  });

  it("lay the canvas out as a grid, a row or a column", () => {
    expect(pageLayoutClass("single", "down")).toBe("flex flex-col items-center gap-6");
    expect(pageLayoutClass("single", "across")).toBe("flex flex-row items-start gap-6");
    expect(pageLayoutClass("grid", "down")).toBe("grid items-start justify-center gap-6");
    expect(pageLayoutClass("double", "down")).toContain("grid-cols-[repeat(2,max-content)]");
  });

  it("Across preserves page order in Double, Cover and Grid", () => {
    flags.add("suite-match");
    const { style } = renderProbe();
    expect(style("f:1")).toEqual({});
    act(() => setPageScroll("across"));
    expect(screen.getByTestId("probe").dataset.scroll).toBe("across");
    expect(style("f:1")).toEqual({ order: 1 });
    act(() => setPageSpread("double"));
    expect(style("f:1")).toEqual({ order: 1, gridColumnStart: 1, gridRowStart: 2 });
    act(() => setPageSpread("cover"));
    expect(style("f:0")).toEqual({ order: 0, gridColumnStart: 1, gridRowStart: 2 });
    expect(style("f:1")).toEqual({ order: 1, gridColumnStart: 2, gridRowStart: 1 });
    act(() => setPageSpread("grid"));
    expect(screen.getByTestId("probe").dataset.spread).toBe("grid");
    expect(screen.getByTestId("probe").dataset.scroll).toBe("across");
    expect(style("f:0")).toEqual({ order: 0 });
  });

  it("shows only the active page or spread in Page by page mode", () => {
    flags.add("suite-match");
    setPageScroll("paged");
    const { style } = renderProbe("f:1");
    expect(style("f:0")).toEqual({ display: "none" });
    expect(style("f:1")).toEqual({ order: 1 });
    expect(style("f:2")).toEqual({ display: "none" });
    act(() => setPageSpread("cover"));
    expect(style("f:0")).toEqual({ display: "none" });
    expect(style("f:2")).toEqual({ order: 2 });
    act(() => setPageSpread("grid"));
    expect(screen.getByTestId("probe").dataset.scroll).toBe("down");
    expect(style("f:0")).toEqual({ order: 0 });
  });

});
