// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useRef } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SelectionQuickBar, type QuickBarMark } from "./selection-quick-bar";

const quickBarCss = readFileSync(join(__dirname, "selection-quick-bar.css"), "utf8");

function mockMatchMedia(narrow: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: narrow && query.includes("max-device-width: 599px"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

function Harness({
  mark,
  onStyle = vi.fn(),
  onMore = vi.fn(),
}: {
  mark: QuickBarMark;
  onStyle?: (patch: Record<string, unknown>) => void;
  onMore?: (point: { x: number; y: number; touch: boolean }) => void;
}) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  return (
    <div data-testid="viewer-viewport">
      <div data-page-key="floor-1:0">
        <div ref={frameRef} data-testid="mark-frame" />
      </div>
      <SelectionQuickBar
        frameRef={frameRef}
        visible
        mark={mark}
        onStyle={onStyle}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
        onMore={onMore}
      />
    </div>
  );
}

const penMark: QuickBarMark = {
  tool: "pen",
  color: "#ff0000",
  opacity: 1,
  widthPx: 2,
  lineStyle: "solid",
  fillable: false,
  lineStyles: ["solid", "dashed", "dotted"],
  locked: false,
};

describe("SelectionQuickBar narrow phone layout (#489)", () => {
  const originalInnerWidth = window.innerWidth;
  const originalInnerHeight = window.innerHeight;

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: originalInnerWidth });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: originalInnerHeight });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("stays visible at 390px with compact colour swatch, reachable More button, and portaled Line popover", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    mockMatchMedia(true);

    const onStyle = vi.fn();
    const onMore = vi.fn();

    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute("data-selection-quick-bar")) return 260;
      if (this.getAttribute("aria-label") === "Line") return 196;
      return 44;
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute("data-selection-quick-bar")) return 48;
      if (this.getAttribute("aria-label") === "Line") return 180;
      return 44;
    });
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute("aria-label") === "Line") return 180;
      return 44;
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") {
        return { left: 0, top: 48, right: 390, bottom: 790, width: 390, height: 742, x: 0, y: 48, toJSON: () => ({}) };
      }
      if (this.getAttribute("data-testid") === "mark-frame") {
        return { left: 100, top: 200, right: 260, bottom: 320, width: 160, height: 120, x: 100, y: 200, toJSON: () => ({}) };
      }
      if (this.hasAttribute("data-selection-quick-bar")) {
        return { left: 50, top: 338, right: 310, bottom: 386, width: 260, height: 48, x: 50, y: 338, toJSON: () => ({}) };
      }
      return { left: 120, top: 340, right: 164, bottom: 384, width: 44, height: 44, x: 120, y: 340, toJSON: () => ({}) };
    });

    render(<Harness mark={penMark} onStyle={onStyle} onMore={onMore} />);

    const bar = document.querySelector<HTMLElement>("[data-selection-quick-bar]")!;
    expect(bar).not.toBeNull();
    await waitFor(() => expect(bar.dataset.visible).toBe("true"));

    const left = Number.parseFloat(bar.style.left);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(left + 260).toBeLessThanOrEqual(390);

    // Compact swatch replaces the 4 preset dots on narrow viewports.
    const colorSwatch = screen.getByRole("button", { name: "Color" });
    expect(colorSwatch.className).toContain("quick-style__swatch");
    expect(screen.queryByRole("button", { name: "Red" })).toBeNull();

    // Clicking More invokes onMore with the button coordinates.
    const moreButton = screen.getByRole("button", { name: "More" });
    fireEvent.click(moreButton);
    expect(onMore).toHaveBeenCalledTimes(1);

    // Clicking Line portals the popover directly under document.body (outside overflow-x: auto).
    const lineButton = screen.getByRole("button", { name: "Line" });
    fireEvent.click(lineButton);
    const lineDialog = await screen.findByRole("dialog", { name: "Line" });
    expect(lineDialog.parentElement).toBe(document.body);
    expect(bar.contains(lineDialog)).toBe(false);
    expect(lineDialog.style.visibility).not.toBe("hidden");

    // Clicking a width option inside the portaled popover updates style without closing prematurely.
    fireEvent.pointerDown(screen.getByRole("button", { name: "Width 4 pt" }));
    fireEvent.click(screen.getByRole("button", { name: "Width 4 pt" }));
    expect(onStyle).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Line" })).not.toBeNull();

    // Escape closes the portaled Line popover and restores focus to the trigger.
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Line" })).toBeNull());
    expect(document.activeElement).toBe(lineButton);
  });

  it("keeps the 3 preset discs plus Custom color on desktop viewports", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    mockMatchMedia(false);

    render(<Harness mark={penMark} />);

    expect(screen.getByRole("button", { name: "Red" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Custom color" })).toBeTruthy();
  });

  it("writes 0% fill opacity and keeps the selected fill color", () => {
    mockMatchMedia(false);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(240);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(48);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(180);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") {
        return new DOMRect(0, 0, 1024, 768);
      }
      if (this.getAttribute("data-testid") === "mark-frame") return new DOMRect(150, 180, 100, 80);
      return new DOMRect(100, 278, 240, 48);
    });
    const onStyle = vi.fn();
    render(
      <Harness
        mark={{ ...penMark, tool: "shape-rect", fillable: true, fillColor: "#00ff00", fillOpacity: 0.5 }}
        onStyle={onStyle}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Border and fill colors" }));
    fireEvent.keyDown(screen.getByRole("slider", { name: "Opacity" }), { key: "Home" });
    expect(onStyle).toHaveBeenLastCalledWith({ fillColor: "#00ff00", fillOpacity: 0 });
  });

  it("clamps .selection-quick-bar width with touch scrolling and preserves 44px phone targets in CSS", () => {
    expect(quickBarCss).toMatch(/\.selection-quick-bar \{[^}]*max-width: calc\(100vw - 20px\);/s);
    expect(quickBarCss).toMatch(/\.selection-quick-bar \{[^}]*overflow-x: auto;/s);
    expect(quickBarCss).toMatch(/\.selection-quick-bar \{[^}]*scrollbar-width: none;/s);
    expect(quickBarCss).toMatch(/\.selection-quick-bar \{[^}]*-webkit-overflow-scrolling: touch;/s);
    expect(quickBarCss).toMatch(/\.selection-quick-bar__button \{[^}]*flex: 0 0 auto;/s);
    expect(quickBarCss).toMatch(/\.selection-quick-bar__popover \{[^}]*position: fixed;[^}]*z-index: 1000;/s);
    const phoneMedia = quickBarCss.match(/@media screen and \(max-device-width: 599px\), screen and \(max-device-height: 599px\), \(pointer: coarse\) \{[\s\S]*?\n\}/)?.[0];
    expect(phoneMedia).toBeTruthy();
    expect(phoneMedia).toMatch(/\.selection-quick-bar__button \{[^}]*width: 44px;[^}]*height: 44px;/s);
  });
});
