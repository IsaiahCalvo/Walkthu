// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PageOrderDisplayProvider,
  pageOrderStyle,
  usePageOrderDisplay,
} from "./page-order-display";
import { getPageSpread, resetPageSpread, setPageSpread } from "./page-spread";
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
});

function Probe({ keys }: { keys: string[] }) {
  const display = usePageOrderDisplay();
  return (
    <div data-testid="probe" data-spread={display.spread}>
      {keys.map((key) => (
        <span key={key} data-key={key} data-style={JSON.stringify(pageOrderStyle(display, key))} />
      ))}
    </div>
  );
}

function renderProbe() {
  const keys = ["f:0", "f:1", "f:2"];
  render(
    <PageOrderDisplayProvider visibleKeys={keys} hiddenKeys={new Set()} enabled={false} order={[]}>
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
