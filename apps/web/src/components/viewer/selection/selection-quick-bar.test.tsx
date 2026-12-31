// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useRef, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { followersLookNow } from "@/lib/follow-frames";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetPropertiesPanelForTests, setPropertiesPanelOpen } from "../properties-panel/properties-panel-store";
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
  onProperties,
  noMore = false,
  noComment = false,
  count,
  link,
  children,
}: {
  mark: QuickBarMark;
  onStyle?: (patch: Record<string, unknown>) => void;
  onMore?: (point: { x: number; y: number; touch: boolean }) => void;
  noMore?: boolean;
  noComment?: boolean;
  count?: number;
  link?: { goTo: string; onFollow?: () => void; onEdit?: () => void };
  onProperties?: () => void;
  children?: ReactNode;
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
        count={count}
        link={link}
        onComment={noComment ? undefined : vi.fn()}
        onProperties={onProperties}
        onMore={noMore ? undefined : onMore}
      />
      {children}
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

describe("a picked measurement", () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    mockMatchMedia(false);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return this.hasAttribute("data-mark-frame") ? new DOMRect(300, 300, 100, 50) : new DOMRect(0, 0, 1000, 700);
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("opens Survey's Measurement card, and a change goes out once", async () => {
    const onMeasure = vi.fn();
    const measure = {
      id: "m1",
      scale: null,
      mark: {
        type: "Polygon",
        left: 0,
        top: 0,
        width: 100,
        height: 50,
        points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }],
        data: { measure: { kind: "area" as const } },
      },
    };
    function Bar() {
      const frameRef = useRef<HTMLDivElement | null>(null);
      return (
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0"><div ref={frameRef} data-mark-frame="" /></div>
          <SelectionQuickBar
            frameRef={frameRef}
            visible
            mark={{ ...penMark, tool: "polygon", fillable: true, lineCard: false, fillEach: false } as QuickBarMark}
            measure={measure}
            onMeasure={onMeasure}
            onStyle={vi.fn()}
            onDelete={vi.fn()}
          />
        </div>
      );
    }
    render(<Bar />);
    expect(screen.queryByRole("button", { name: "Line", hidden: true })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Measurement", hidden: true }));
    const label = await screen.findByRole("textbox", { name: "Label", hidden: true });
    fireEvent.change(label, { target: { value: "Lobby" } });
    fireEvent.blur(label);
    expect(onMeasure).toHaveBeenCalledTimes(1);
    expect(onMeasure.mock.calls[0]![0]).toEqual({ label: "Lobby" });
  });
});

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

  it("a desktop window dragged to 390px keeps the desktop bar: discs, a reachable More button, and a portaled Line popover", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    // A desktop screen: the window's width never picks the phone layout.
    mockMatchMedia(false);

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

    expect(bar.dataset.phone).toBeUndefined();
    expect(screen.getByRole("button", { name: "Red" })).toBeTruthy();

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

  it("on a phone holds Comment, Duplicate, Delete and More, as Survey's phone bar", async () => {
    mockMatchMedia(true);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(150);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(48);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") return new DOMRect(0, 0, 390, 844);
      if (this.getAttribute("data-testid") === "mark-frame") return new DOMRect(100, 200, 160, 120);
      return new DOMRect(0, 0, 0, 0);
    });
    render(<Harness mark={penMark} onProperties={vi.fn()} />);
    const bar = document.querySelector<HTMLElement>("[data-selection-quick-bar]")!;
    await waitFor(() => expect(bar.dataset.visible).toBe("true"));
    expect(bar.dataset.phone).toBe("true");
    const names = Array.from(bar.querySelectorAll("button")).map((button) => button.getAttribute("aria-label"));
    expect(names).toEqual(["Comment", "Duplicate", "Delete", "More"]);
  });

  it("on a phone a picked link says where it goes, and Duplicate makes the room (KAL-1018)", async () => {
    mockMatchMedia(true);
    // Too wide with every button, and fits without Duplicate.
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.dataset.tight?.includes("duplicate") ? 350 : 390;
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") return new DOMRect(0, 0, 390, 844);
      if (this.getAttribute("data-testid") === "mark-frame") return new DOMRect(100, 200, 160, 120);
      return new DOMRect(0, 0, 0, 0);
    });
    const link = { goTo: "Go to page 3", onFollow: vi.fn(), onEdit: vi.fn() };
    const { rerender } = render(<Harness mark={penMark} link={link} />);
    const bar = document.querySelector<HTMLElement>("[data-selection-quick-bar]")!;
    await waitFor(() => expect(bar.dataset.tight).toBe("duplicate"));
    expect(screen.getByRole("button", { name: "Go to page 3" }).textContent).toBe("Go to page 3");
    // Its words set its width, on a phone and under a tablet's finger.
    const wide = quickBarCss.match(/[^{}]*button--text\s*\{\s*width: auto;[^}]*\}/g) ?? [];
    expect(wide.some((rule) => rule.includes('[data-phone="true"]'))).toBe(true);
    expect(quickBarCss.split("(pointer: coarse) {").at(-1)).toMatch(/button--text \{ width: auto; \}/);
    // The next mark needs less, and has Duplicate back.
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(150);
    rerender(<Harness mark={penMark} />);
    await waitFor(() => expect(bar.dataset.tight).toBeUndefined());
  });

  it("on a phone More opens the mark menu, so Properties and Edit text stay reachable", async () => {
    mockMatchMedia(true);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(150);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(48);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") return new DOMRect(0, 0, 390, 844);
      if (this.getAttribute("data-testid") === "mark-frame") return new DOMRect(100, 200, 160, 120);
      return new DOMRect(0, 0, 0, 0);
    });
    const onMore = vi.fn();
    render(<Harness mark={penMark} onMore={onMore} />);
    const bar = document.querySelector<HTMLElement>("[data-selection-quick-bar]")!;
    await waitFor(() => expect(bar.dataset.visible).toBe("true"));
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it("keeps Duplicate, and only it, for a locked mark with no Comment and no More", async () => {
    mockMatchMedia(true);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(150);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(48);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") return new DOMRect(0, 0, 390, 844);
      if (this.getAttribute("data-testid") === "mark-frame") return new DOMRect(100, 200, 160, 120);
      return new DOMRect(0, 0, 0, 0);
    });
    render(<Harness mark={{ ...penMark, locked: true }} noMore noComment />);
    const bar = document.querySelector<HTMLElement>("[data-selection-quick-bar]")!;
    await waitFor(() => expect(bar.dataset.visible).toBe("true"));
    expect([...bar.querySelectorAll("button")].map((button) => button.getAttribute("aria-label"))).toEqual(["Duplicate"]);
  });

  it("on a phone docks at the foot of the page, centred, on the pinned bar laid over it (KAL-962)", async () => {
    mockMatchMedia(true);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(150);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(48);
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
      return (this.hasAttribute("data-viewer-occluder") ? [new DOMRect(0, 700, 390, 68)] : []) as unknown as DOMRectList;
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") return new DOMRect(0, 0, 390, 844);
      if (this.getAttribute("data-testid") === "mark-frame") return new DOMRect(100, 600, 160, 120);
      if (this.hasAttribute("data-viewer-occluder")) return new DOMRect(0, 700, 390, 68);
      return new DOMRect(0, 0, 0, 0);
    });
    render(
      <Harness mark={penMark}>
        <div data-viewer-occluder="" />
      </Harness>,
    );
    const bar = document.querySelector<HTMLElement>("[data-selection-quick-bar]")!;
    await waitFor(() => expect(bar.dataset.visible).toBe("true"));
    // Drawboard's phone bar: fixed at the foot, standing 8px (Survey's DOCKED_BAR_GAP) over the bar
    // that starts at 700, centred in the 390px page, whatever the mark.
    expect(Number.parseFloat(bar.style.top)).toBe(700 - 8 - 48);
    expect(Number.parseFloat(bar.style.left)).toBe(120);
    expect(screen.getByRole("status", { name: "1 mark picked" }).textContent).toBe("1");
  });

  it("on a phone the bar stands still behind Measurement's drawer, which covers the mark (KAL-1064)", async () => {
    mockMatchMedia(true);
    let coveredFrom = 700;
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(150);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(48);
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
      return (this.hasAttribute("data-viewer-occluder") ? [new DOMRect(0, coveredFrom, 390, 844 - coveredFrom)] : []) as unknown as DOMRectList;
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") return new DOMRect(0, 0, 390, 844);
      if (this.hasAttribute("data-mark-frame")) return new DOMRect(100, 500, 160, 120);
      if (this.hasAttribute("data-viewer-occluder")) return new DOMRect(0, coveredFrom, 390, 844 - coveredFrom);
      return new DOMRect(0, 0, 0, 0);
    });
    const measure = {
      id: "m1",
      scale: null,
      mark: { type: "Line", left: 0, top: 0, width: 100, height: 0, x1: 0, y1: 0, x2: 100, y2: 0, data: { measure: { kind: "length" as const } } },
    };
    function Bar() {
      const frameRef = useRef<HTMLDivElement | null>(null);
      return (
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0"><div ref={frameRef} data-mark-frame="" /></div>
          <div data-viewer-occluder="" />
          <SelectionQuickBar frameRef={frameRef} visible mark={penMark} measure={measure} onMeasure={vi.fn()} onStyle={vi.fn()} onDelete={vi.fn()} />
        </div>
      );
    }
    render(<Bar />);
    const bar = document.querySelector<HTMLElement>("[data-selection-quick-bar]")!;
    await waitFor(() => expect(bar.dataset.visible).toBe("true"));
    fireEvent.click(screen.getByRole("button", { name: "Measurement" }));
    const drawer = await screen.findByRole("dialog", { name: "Measurement", hidden: true });
    coveredFrom = 300;
    act(() => followersLookNow());
    expect(drawer.isConnected).toBe(true);
    expect(bar.dataset.visible).toBe("true");
  });

  it("on a phone stands on native's pinned tools bar (BridgeLook.footInset)", async () => {
    mockMatchMedia(true);
    document.documentElement.style.setProperty("--phone-foot-inset", "62px");
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(150);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(48);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") return new DOMRect(0, 0, 390, 844);
      if (this.getAttribute("data-testid") === "mark-frame") return new DOMRect(100, 200, 160, 120);
      return new DOMRect(0, 0, 0, 0);
    });
    try {
      render(<Harness mark={penMark} />);
      const bar = document.querySelector<HTMLElement>("[data-selection-quick-bar]")!;
      await waitFor(() => expect(bar.dataset.visible).toBe("true"));
      // The page area ends at the window's foot (jsdom's 768).
      expect(Number.parseFloat(bar.style.top)).toBe(window.innerHeight - 62 - 8 - 48);
    } finally {
      document.documentElement.style.removeProperty("--phone-foot-inset");
    }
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
    expect(onStyle).toHaveBeenLastCalledWith({ fillColor: "#00ff00", fillOpacity: 0 }, undefined);
  });

  it("clamps .selection-quick-bar width with touch scrolling and preserves 44px phone targets in CSS", () => {
    expect(quickBarCss).toMatch(/\.selection-quick-bar \{[^}]*max-width: calc\(100vw - 20px\);/s);
    expect(quickBarCss).toMatch(/\.selection-quick-bar \{[^}]*overflow-x: auto;/s);
    expect(quickBarCss).toMatch(/\.selection-quick-bar \{[^}]*scrollbar-width: none;/s);
    expect(quickBarCss).toMatch(/\.selection-quick-bar \{[^}]*-webkit-overflow-scrolling: touch;/s);
    expect(quickBarCss).toMatch(/\.selection-quick-bar__button \{[^}]*flex: 0 0 auto;/s);
    expect(quickBarCss).toMatch(/\.selection-quick-bar__popover \{[^}]*position: fixed;[^}]*z-index: 101;/s);
    const phoneMedia = quickBarCss.match(/@media screen and \(max-device-width: 599px\) and \(pointer: coarse\), screen and \(max-device-height: 599px\) and \(pointer: coarse\), screen and \(max-device-width: 599px\) and \(hover: none\), screen and \(max-device-height: 599px\) and \(hover: none\), screen and \(max-device-width: 599px\) and \(any-pointer: coarse\) and \(max-device-aspect-ratio: 5\/9\), screen and \(max-device-height: 599px\) and \(any-pointer: coarse\) and \(min-device-aspect-ratio: 9\/5\), \(pointer: coarse\) \{[\s\S]*?\n\}/)?.[0];
    expect(phoneMedia).toBeTruthy();
    expect(phoneMedia).toMatch(/\.selection-quick-bar__button \{[^}]*width: 44px;[^}]*height: 44px;/s);
  });

  it("steps away while a modal phone sheet is open, since the sheet sits below its layer, but not for a shut one", () => {
    const rule = quickBarCss.match(/([^{}]*)\{\s*visibility: hidden;/)?.[1] ?? "";
    const sheetSelector = rule.split(",").map((part) => part.replace(/\/\*[\s\S]*?\*\//g, "").trim()).find((part) => part.includes("phone-sheet"));
    expect(sheetSelector).toBeTruthy();
    const bar = document.createElement("div");
    bar.className = "selection-quick-bar";
    bar.dataset.phone = "true";
    const sheet = document.createElement("div");
    sheet.className = "phone-sheet";
    document.body.append(bar, sheet);
    try {
      // A shut sheet stays in the page, hidden (the phone's Pages sheet):
      // the bar, and its Delete, must still show.
      sheet.hidden = true;
      expect(bar.matches(sheetSelector!)).toBe(false);
      sheet.hidden = false;
      expect(bar.matches(sheetSelector!)).toBe(true);
    } finally {
      bar.remove();
      sheet.remove();
    }
  });
});

describe("SelectionQuickBar by the kind of mark, as Survey's bar", () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    mockMatchMedia(false);
    resetPropertiesPanelForTests();
    window.localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const names = () =>
    Array.from(document.querySelectorAll("[data-selection-quick-bar] button")).map((button) => button.getAttribute("aria-label"));

  // jsdom lays nothing out, so an open card stays hidden: read it by its mark.
  const openCard = (name: string) => document.querySelector<HTMLElement>(`[data-card="${name}"]`)!;

  it("a line has Start and end, and picking an ending writes that end only", () => {
    const onStyle = vi.fn();
    render(
      <Harness
        mark={{ ...penMark, tool: "shape-line", ends: { start: "none", end: "none" } }}
        onStyle={onStyle}
        onProperties={vi.fn()}
      />,
    );
    expect(names()).toEqual([
      "Red", "Blue", "Black", "Custom color", "Line", "Start and end",
      "Comment", "Duplicate", "Delete", "Expand menu", "More",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Start and end" }));
    const card = openCard("Start and end");
    const endings = Array.from(card.querySelectorAll("button")).filter((b) => /arrow/i.test(b.getAttribute("aria-label") ?? ""));
    fireEvent.click(endings[0]!);
    expect(Object.keys(onStyle.mock.calls[0]![0])).toEqual(["endArrowhead"]);
  });

  it("a text box has its words' controls, and they write words, not the frame", () => {
    const onStyle = vi.fn();
    render(
      <Harness
        mark={{
          ...penMark,
          tool: "text",
          fillable: true,
          fillColor: "none",
          text: { color: "#000000", sizePt: 16, fontFamily: "Helvetica", bold: false, textAlign: "left", verticalAlign: "top" },
        }}
        onStyle={onStyle}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Bold" }));
    expect(onStyle).toHaveBeenLastCalledWith({ textFormat: { bold: true } });
    fireEvent.click(screen.getByRole("button", { name: "Larger text" }));
    expect(onStyle.mock.lastCall![0].fontSizePx).toBeGreaterThan(16);
    fireEvent.click(screen.getByRole("button", { name: "Text color" }));
    const card = openCard("Text color");
    fireEvent.click(card.querySelector('button[aria-label*="Red" i]')!);
    expect(Object.keys(onStyle.mock.lastCall![0])).toEqual(["textColor"]);
  });

  const words = { color: "#000000", sizePt: 16, fontFamily: "Helvetica", bold: false, textAlign: "center", verticalAlign: "middle" } as const;

  it("one button sets where the words sit, both ways in one write, and its card goes", () => {
    const onStyle = vi.fn();
    render(<Harness mark={{ ...penMark, tool: "callout", text: words }} onStyle={onStyle} />);
    expect(screen.queryByRole("button", { name: /^Align/ })).toBeNull();
    const button = screen.getByRole("button", { name: "Text alignment, middle center" });
    expect(button.getAttribute("data-tip")).toBe("Text alignment");
    expect(button.querySelectorAll("circle.is-current")).toHaveLength(1);
    fireEvent.click(button);
    const spots = Array.from(openCard("Text alignment").querySelectorAll<HTMLElement>("[data-text-align-cell]"));
    expect(spots).toHaveLength(9);
    expect(spots.filter((spot) => spot.getAttribute("aria-checked") === "true").map((spot) => spot.dataset.textAlignCell)).toEqual(["middle-center"]);
    fireEvent.click(within(openCard("Text alignment")).getByLabelText("Bottom right"));
    expect(onStyle.mock.calls).toEqual([[{ textFormat: { textAlign: "right", verticalAlign: "bottom" } }]]);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(openCard("Text alignment").hasAttribute("data-leaving")).toBe(true);
  });

  it("dims the rows a snug box has no room for, and lights no spot for boxes that differ", () => {
    const onStyle = vi.fn();
    render(<Harness mark={{ ...penMark, tool: "text", text: { ...words, canMoveUpDown: false }, mixed: { align: true } }} onStyle={onStyle} />);
    const button = screen.getByRole("button", { name: "Text alignment, mixed" });
    expect(button.querySelector(".is-current")).toBeNull();
    fireEvent.click(button);
    const top = within(openCard("Text alignment")).getByLabelText("Top left");
    expect(top.getAttribute("aria-disabled")).toBe("true");
    expect(top.getAttribute("data-tip")).toBe("Make the box taller to move text up or down");
    fireEvent.click(top);
    expect(onStyle).not.toHaveBeenCalled();
    expect(openCard("Text alignment").querySelector('[aria-checked="true"]')).toBeNull();
    fireEvent.click(within(openCard("Text alignment")).getByLabelText("Middle left"));
    expect(onStyle).toHaveBeenCalledWith({ textFormat: { textAlign: "left", verticalAlign: "middle" } });
  });

  it("leads with the count for several marks", () => {
    render(<Harness mark={penMark} count={2} />);
    expect(screen.getByRole("status", { name: "2 marks picked" }).textContent).toBe("2");
  });

  it("the style buttons and Expand menu step aside while the Properties panel is open", () => {
    render(<Harness mark={penMark} onProperties={vi.fn()} />);
    act(() => setPropertiesPanelOpen(true));
    expect(names()).toEqual(["Comment", "Duplicate", "Delete", "More"]);
    act(() => setPropertiesPanelOpen(false));
    expect(names()).toContain("Expand menu");
  });
});
