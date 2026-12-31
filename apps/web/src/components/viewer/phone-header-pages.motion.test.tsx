// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhoneHeaderPages } from "./phone-header-pages";
import { ViewerModeProvider } from "./viewer-mode";

vi.mock("@/lib/release-channel", () => ({ isWebFeatureOn: () => false }));

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("max-device-width: 599px"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("phone Zoom and fit menu motion (#653)", () => {
  it("goes at once when no exit animation runs (Reduce motion)", () => {
    renderHeader();
    fireEvent.click(screen.getByRole("button", { name: "Zoom and fit options" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("phone-header-zoom-menu")).toBeNull();
  });

  it("drops in on the menu time and slides back out before it goes", () => {
    // jsdom runs no CSS: stand in for the browser's running exit animation.
    const getAnimations = vi.fn(() => [{} as Animation]);
    Object.defineProperty(HTMLElement.prototype, "getAnimations", { configurable: true, value: getAnimations });
    vi.useFakeTimers();
    try {
      renderHeader();
      fireEvent.click(screen.getByRole("button", { name: "Zoom and fit options" }));
      expect(screen.getByTestId("phone-header-zoom-menu").hasAttribute("data-leaving")).toBe(false);

      fireEvent.keyDown(document, { key: "Escape" });
      const leaving = screen.getByTestId("phone-header-zoom-menu");
      expect(leaving.hasAttribute("data-leaving")).toBe(true);
      // jsdom fires no animationend, so the backstop timer ends the exit.
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(screen.queryByTestId("phone-header-zoom-menu")).toBeNull();
    } finally {
      delete (HTMLElement.prototype as { getAnimations?: unknown }).getAnimations;
    }
  });

  it("uses the shared menu times, which Reduce motion sets to 0", () => {
    const css = readFileSync(join(__dirname, "phone-header-pages.css"), "utf8");
    expect(css).toContain("animation: phone-header-menu-in var(--motion-menu) var(--ease-out)");
    expect(css).toContain("animation: phone-header-menu-out var(--motion-menu-exit) var(--ease-in) forwards");
  });
});

function renderHeader() {
  render(
    <ViewerModeProvider value={{ mode: "edit" }}>
        <PhoneHeaderPages
          activePageNumber={1}
          pageCount={2}
          scale={1}
          zoomMode="fit-width"
          onPageNumberChange={vi.fn()}
          onZoomIn={vi.fn()}
          onZoomOut={vi.fn()}
          onZoomPercentChange={vi.fn()}
          onFitPage={vi.fn()}
          onFitWidth={vi.fn()}
          onFitHeight={vi.fn()}
        />
      </ViewerModeProvider>,
  );
}
