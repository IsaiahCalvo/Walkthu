// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { PhoneSheet, SHEET_DISMISS_DY, currentTranslateY, focusStayedWithSheet, releaseOutcome, revealInScroller } from "./phone-sheet";

const css = readFileSync(join(__dirname, "phone-sheet.css"), "utf8");

function Harness({ onClose = vi.fn() }: { onClose?: () => void }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open</button>
      <PhoneSheet
        open={open}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        label="Properties"
        title="1 mark"
        subtitle="Rectangle"
        testId="sheet"
      >
        <input aria-label="X" />
        <button type="button">Apply</button>
      </PhoneSheet>
    </>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetBackLayersForTests();
  vi.unstubAllGlobals();
});

describe("releaseOutcome (Survey's dismiss numbers)", () => {
  it("closes past 82px of pull or on a firm downward flick, else settles", () => {
    expect(releaseOutcome(SHEET_DISMISS_DY, 0)).toBe("close");
    expect(releaseOutcome(40, 0)).toBe("settle");
    expect(releaseOutcome(20, 0.9)).toBe("close");
    expect(releaseOutcome(120, -0.9)).toBe("settle");
  });
});

describe("PhoneSheet", () => {
  it("is a modal dialog with a grab handle, a 16px title and a backdrop", async () => {
    render(<Harness />);
    const sheet = screen.getByRole("dialog", { name: "Properties" });
    expect(sheet.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByTestId("sheet-handle")).toBeTruthy();
    expect(screen.getByTestId("sheet-backdrop")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "1 mark" })).toBeTruthy();
    // Focus goes to its first button, never to the field (no keyboard pops up).
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close properties" })));
  });

  it("closes on Escape, on the backdrop, and on its close button, then slides out", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    fireEvent.click(await screen.findByTestId("sheet-backdrop"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("takes no keys while it slides out: inert, and a second Escape closes nothing again", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const sheet = screen.getByRole("dialog");
    fireEvent.keyDown(sheet, { key: "Escape" });
    fireEvent.keyDown(sheet, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(sheet.getAttribute("data-phase")).toBe("closing"));
    expect(sheet.hasAttribute("inert")).toBe(true);
    fireEvent.click(screen.getByTestId("sheet-backdrop"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("hears a later close when its owner refused the first (busy)", async () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(
      <PhoneSheet open onClose={onClose} label="Save" title="Saving" testId="busy">
        <button type="button">Wait</button>
      </PhoneSheet>,
    );
    await act(async () => {});
    fireEvent.keyDown(screen.getByTestId("busy"), { key: "Escape" });
    act(() => {
      vi.advanceTimersByTime(150);
    });
    fireEvent.keyDown(screen.getByTestId("busy"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("keeps Tab inside the sheet", async () => {
    render(<Harness />);
    const apply = screen.getByRole("button", { name: "Apply" });
    act(() => apply.focus());
    fireEvent.keyDown(apply, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close properties" }));
  });

  it("follows the finger down the handle and closes when let go past the line", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    await waitFor(() => expect(screen.getByRole("dialog").dataset.phase).toBe("open"));
    const handle = screen.getByTestId("sheet-handle");
    const sheet = screen.getByRole("dialog");
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    // A slow 40px pull settles back.
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 500 });
    clock = 400;
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 540 });
    expect(sheet.style.transform).toBe("translateY(40px)");
    clock = 800;
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 540 });
    expect(onClose).not.toHaveBeenCalled();
    expect(sheet.style.transform).toBe("translateY(0)");

    // A slow 120px pull closes it.
    clock = 1000;
    fireEvent.pointerDown(handle, { pointerId: 2, clientY: 500 });
    clock = 1400;
    fireEvent.pointerMove(handle, { pointerId: 2, clientY: 620 });
    clock = 1800;
    fireEvent.pointerUp(handle, { pointerId: 2, clientY: 620 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on a quick flick down, however short", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    await waitFor(() => expect(screen.getByRole("dialog").dataset.phase).toBe("open"));
    const handle = screen.getByTestId("sheet-handle");
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 500 });
    clock = 20;
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 520 });
    clock = 40;
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 540 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on the back gesture before the page leaves", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    expect((window.history.state as Record<string, unknown> | null)?.walkthruBackLayer).toBeTruthy();
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("clears the home bar once, on the sheet itself, and sets the phone type scale", () => {
    const sheetRule = css.match(/\.phone-sheet \{[^}]*\}/)?.[0] ?? "";
    expect(sheetRule.match(/safe-area-inset-bottom/g)).toHaveLength(1);
    // The short-screen rule replaces it (max of the two), never adds to it.
    // (Standard's height counts the home bar once more: it is a height, not
    // padding, as Survey's --mobile-panel-standard.)
    const paddings = css.replace(/\.phone-sheet\[data-detent="standard"\] \{[^}]*\}/, "");
    expect(paddings.match(/safe-area-inset-bottom/g)).toHaveLength(2);
    expect(css).toContain("padding-bottom: max(12px, env(safe-area-inset-bottom, 0px));");
    expect(css).toMatch(/\.phone-sheet__title \{[^}]*font-size: 16px;[^}]*font-weight: 700;/s);
    expect(css).toMatch(/\.phone-sheet__subtitle \{[^}]*font-size: 12px;/s);
    expect(sheetRule).toContain("font-size: 14px;");
    expect(css).toMatch(/\.phone-sheet__close \{[^}]*width: 44px;[^}]*height: 44px;/s);
  });

  it("stands on the visible area's bottom, so the iOS keyboard never covers its fields", () => {
    const sheetRule = css.match(/\.phone-sheet \{[\s\S]*?\n\}/)?.[0] ?? "";
    expect(sheetRule).toContain("bottom: max(0px, calc(100% - var(--app-viewport-top, 0px) - var(--app-viewport-height, 100%)));");
    expect(sheetRule).toContain("var(--app-viewport-height, 100dvh) * 0.65");
    expect(sheetRule).not.toMatch(/\b65dvh\b/);
  });

  it("caps at the visible height less 56px on a short screen or with the keyboard up (KAL-931 P2)", () => {
    const short = css.slice(css.indexOf("@media (max-height: 499px)"));
    expect(short).toMatch(/max-height: calc\(var\(--app-viewport-height, 100dvh\) - 56px\);/);
    const keyboard = css.match(/html\[data-keyboard-open="true"\] \.phone-sheet\[data-size="tall"\] \{[^}]*\}/)?.[0] ?? "";
    expect(keyboard).toContain("max-height: calc(var(--app-viewport-height, 100dvh) - 56px);");
    expect(keyboard).toContain("padding-bottom: 12px;");
    expect(keyboard).not.toContain("safe-area");
  });

  it("scrolls only its own body to show a field that takes focus", () => {
    const scroller = document.createElement("div");
    const field = document.createElement("input");
    scroller.appendChild(field);
    vi.spyOn(scroller, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 400, 390, 200));
    vi.spyOn(field, "getBoundingClientRect").mockReturnValue(new DOMRect(16, 620, 300, 40));
    scroller.scrollTop = 10;
    revealInScroller(scroller, field);
    // 660 + 12 margin - 600 = 72 more.
    expect(scroller.scrollTop).toBe(82);
  });

  it("reads where a sliding sheet is drawn", () => {
    const element = document.createElement("div");
    vi.spyOn(window, "getComputedStyle").mockReturnValue({ transform: "matrix(1, 0, 0, 1, 0, 120.5)" } as CSSStyleDeclaration);
    expect(currentTranslateY(element)).toBe(120.5);
  });

  it("opened again while it slides out, rises from where it is, never from the bottom edge", async () => {
    render(<Harness />);
    const sheet = screen.getByRole("dialog", { name: "Properties" });
    await waitFor(() => expect(sheet.dataset.phase).toBe("open"));
    fireEvent.click(screen.getByRole("button", { name: "Close properties" }));
    await waitFor(() => expect(sheet.dataset.phase).toBe("closing"));
    const real = window.getComputedStyle;
    vi.spyOn(window, "getComputedStyle").mockImplementation((element: Element, pseudo?: string | null) =>
      element === sheet ? ({ transform: "matrix(1, 0, 0, 1, 0, 140)" } as CSSStyleDeclaration) : real(element, pseudo),
    );
    // Every style the sheet passed through on its way (each record's old value).
    const seen: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) seen.push(record.oldValue ?? "");
    });
    observer.observe(sheet, { attributes: true, attributeFilter: ["style"], attributeOldValue: true });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await waitFor(() => expect(sheet.dataset.phase).toBe("entering"));
    await waitFor(() => expect(seen.some((style) => style.includes("translateY(140px)"))).toBe(true));
    observer.disconnect();
    // The closing slide's own translateY(100%) is where it came from; it is
    // never put back once the sheet starts to rise.
    const rise = seen.slice(seen.findIndex((style) => style.includes("translateY(140px)")));
    expect(rise.some((style) => style.includes("translateY(100%)"))).toBe(false);
    expect(sheet.style.transform).toBe("translateY(0)");
  });
});

describe("focus back on close (KAL-948)", () => {
  function Toggle() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Open</button>
        <button type="button">Workspace</button>
        <PhoneSheet open={open} onClose={() => setOpen(false)} label="Hub" title="Pages" testId="sheet">
          <button type="button">Row</button>
        </PhoneSheet>
      </>
    );
  }

  it("goes back to the opener when focus is still in the sheet", async () => {
    render(<Toggle />);
    const opener = screen.getByRole("button", { name: "Open" });
    act(() => opener.focus());
    fireEvent.click(opener);
    await waitFor(() => expect(screen.getByTestId("sheet").contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(screen.getByTestId("sheet"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("sheet")).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it("leaves focus on a panel opened while it slid away", async () => {
    render(<Toggle />);
    const opener = screen.getByRole("button", { name: "Open" });
    act(() => opener.focus());
    fireEvent.click(opener);
    await waitFor(() => expect(screen.getByTestId("sheet").contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(screen.getByTestId("sheet"), { key: "Escape" });
    const workspace = screen.getByRole("button", { name: "Workspace" });
    act(() => workspace.focus());
    await waitFor(() => expect(screen.queryByTestId("sheet")).toBeNull());
    expect(document.activeElement).toBe(workspace);
  });
});

describe("focusStayedWithSheet", () => {
  it("is true for focus in the sheet or on the page, false elsewhere", () => {
    const sheet = document.createElement("div");
    const inside = document.createElement("button");
    const outside = document.createElement("button");
    sheet.append(inside);
    document.body.append(sheet, outside);
    expect(focusStayedWithSheet(sheet, inside)).toBe(true);
    expect(focusStayedWithSheet(sheet, document.body)).toBe(true);
    expect(focusStayedWithSheet(null, document.body)).toBe(true);
    expect(focusStayedWithSheet(sheet, outside)).toBe(false);
    sheet.remove();
    outside.remove();
  });
});
