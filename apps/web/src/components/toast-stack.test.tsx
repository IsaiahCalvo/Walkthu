// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { placeBesidePanels, placeToastStack, settleToastStack, StackedToast, toastStack } from "./toast-stack";

const globals = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
const templates = readFileSync(path.resolve(__dirname, "upload/templates-panel.tsx"), "utf8");

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduce }) as unknown as typeof window.matchMedia;
}

function Toast({ show, words }: { show: boolean; words: string | null }) {
  return (
    <StackedToast show={show}>
      <div role="status">{words}</div>
    </StackedToast>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  setReducedMotion(false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("viewer toast stack (KAL-865)", () => {
  it("puts every toast in one stack so two never cover each other", () => {
    render(
      <>
        <Toast show words="Marks hidden" />
        <Toast show words="Imported PDF edit saved" />
      </>,
    );
    const rows = screen.getAllByRole("status").map((toast) => toast.parentElement!);
    expect(rows[0].parentElement).toBe(rows[1].parentElement);
    expect(rows[0].parentElement!.hasAttribute("data-toast-stack")).toBe(true);
  });

  it("moves aside for an open side panel in a small window, and back when it closes (KAL-1054)", () => {
    const rect = (left: number, right: number) => ({ left, right, top: 0, bottom: 700, width: right - left, height: 700, x: left, y: 0 }) as DOMRect;
    const viewer = document.createElement("div");
    viewer.setAttribute("data-testid", "viewer-viewport");
    const panel = document.createElement("div");
    document.body.append(viewer, panel);
    viewer.getBoundingClientRect = () => rect(48, 872);
    panel.getBoundingClientRect = () => rect(48, 368);
    for (const node of [viewer, panel]) node.getClientRects = () => [{}] as unknown as DOMRectList;
    vi.stubGlobal("innerWidth", 920);
    const host = document.createElement("div");
    const row = document.createElement("div");
    Object.defineProperty(row, "offsetWidth", { value: 420 });
    host.append(row);
    document.body.append(host);
    try {
      placeBesidePanels(host);
      expect(host.style.translate).toBe("");
      panel.setAttribute("data-viewer-occluder", "");
      placeBesidePanels(host);
      expect(host.style.translate).toBe("130px");
      panel.removeAttribute("data-viewer-occluder");
      placeBesidePanels(host);
      expect(host.style.translate).toBe("");
    } finally {
      vi.unstubAllGlobals();
      for (const node of [viewer, panel, host]) node.remove();
    }
  });

  it("stands a toast with an Undo at a phone's foot, apart from the others (KAL-1018)", () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    render(
      <>
        <Toast show words="Saved" />
        <StackedToast show undo>
          <div role="status">Deleted page 2</div>
        </StackedToast>
      </>,
    );
    const host = (words: string) => screen.getByText(words).closest("[data-toast-stack]")!;
    expect(host("Saved").hasAttribute("data-toast-foot")).toBe(false);
    expect(host("Deleted page 2").hasAttribute("data-toast-foot")).toBe(true);
    // Clear of an open sheet's bottom row, as Survey's (UndoToast.css).
    expect(globals).toMatch(/:has\(\.phone-sheet:not\(\.is-collapsed\)\) \[data-toast-stack\]\[data-toast-foot\] \{\s*bottom: calc\(var\(--phone-dock-bar\) \+ 80px\);/);
  });

  it("keeps a leaving toast's last words on screen, inert, for the toast exit time", () => {
    const { rerender } = render(<Toast show words="Couldn't save" />);
    const card = screen.getByRole("status");
    expect(card.hasAttribute("data-toast-motion")).toBe(true);

    // The reason went away, and the words with it.
    rerender(<Toast show={false} words={null} />);
    expect(screen.queryByRole("status")).toBeNull();
    const leaving = document.querySelector<HTMLElement>("[data-toast-motion][data-leaving]");
    expect(leaving?.textContent).toBe("Couldn't save");
    expect(leaving?.getAttribute("aria-hidden")).toBe("true");
    expect(leaving?.hasAttribute("inert")).toBe(true);

    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(document.querySelector("[data-toast-motion]")).toBeNull();
  });

  it("glides the toasts that stay to their new row instead of jumping", () => {
    const host = toastStack();
    const row = document.createElement("div");
    host.appendChild(row);
    const animate = vi.fn();
    row.animate = animate as unknown as typeof row.animate;
    let top = 40;
    Object.defineProperty(row, "offsetTop", { get: () => top, configurable: true });
    settleToastStack(host);
    expect(animate).not.toHaveBeenCalled();

    // The toast under it went: this one drops 40px into its row.
    top = 80;
    settleToastStack(host);
    expect(animate).toHaveBeenCalledWith(
      [{ translate: "0 -40px" }, { translate: "0 0" }],
      { duration: 150, easing: "cubic-bezier(0.33, 1, 0.68, 1)" },
    );

    setReducedMotion(true);
    animate.mockClear();
    top = 20;
    settleToastStack(host);
    expect(animate).not.toHaveBeenCalled();
    row.remove();
  });

  it("leaves on the toast exit time, transform and opacity only", () => {
    expect(globals).toContain(
      "[data-toast-motion][data-leaving] {\n  animation: wt-toast-out var(--motion-toast-exit) var(--ease-in) forwards;\n  pointer-events: none;\n}",
    );
    // Survey's exit drops half the rise: 4px (motion.css, KAL-907 round 5).
    expect(globals).toMatch(/@keyframes wt-toast-out \{\s*to \{\s*opacity: 0;[\s\S]*?translate: 0 4px;\s*\}\s*\}/);
  });

  it("gives Templates no toast of its own: it uses Home's stack (KAL-931)", () => {
    expect(templates).toContain("useHomeToast()");
    expect(templates).toContain("{toast.node}");
    expect(templates).not.toMatch(/translate-y-2 opacity-0 duration-\[var\(--motion-toast-exit\)\]/);
  });
});

describe("one toast clock (M8, Survey's TOAST_DURATION_MS)", () => {
  it("keeps news up 3s and an error 9s, and pauses under the mouse", () => {
    const done = vi.fn();
    const { rerender } = render(
      <StackedToast show kind="info" onDone={done}>
        <div data-testid="t">Saved</div>
      </StackedToast>,
    );
    act(() => {
      vi.advanceTimersByTime(2900);
    });
    expect(done).not.toHaveBeenCalled();
    // The mouse over it holds the clock.
    const row = screen.getByTestId("t").parentElement!;
    act(() => {
      row.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
      row.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(done).not.toHaveBeenCalled();
    act(() => {
      row.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" }));
      row.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
    });
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(done).toHaveBeenCalledTimes(1);

    const error = vi.fn();
    rerender(
      <StackedToast show kind="error" onDone={error}>
        <div>Not saved</div>
      </StackedToast>,
    );
    act(() => {
      vi.advanceTimersByTime(8900);
    });
    expect(error).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("pauses while focus is in it or a finger is held on it, as Survey's ToastHost", () => {
    const done = vi.fn();
    render(
      <StackedToast show kind="info" onDone={done}>
        <div data-testid="t">
          Saved <button type="button">Undo</button>
        </div>
      </StackedToast>,
    );
    const row = screen.getByTestId("t").parentElement!;
    act(() => {
      fireEvent.focus(screen.getByRole("button", { name: "Undo" }));
    });
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(done).not.toHaveBeenCalled();
    act(() => {
      fireEvent.blur(screen.getByRole("button", { name: "Undo" }));
      fireEvent.pointerDown(row, { pointerType: "touch" });
    });
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(done).not.toHaveBeenCalled();
    act(() => {
      fireEvent.pointerUp(row, { pointerType: "touch" });
    });
    act(() => {
      vi.advanceTimersByTime(3100);
    });
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("on a desk stands 12px clear of a bar along the bottom, and follows a resize", () => {
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const bar = document.createElement("div");
    bar.setAttribute("data-toast-bottom-chrome", "");
    bar.getBoundingClientRect = () => ({ top: 751, bottom: 800, left: 0, right: 600, width: 600, height: 49, x: 0, y: 751, toJSON: () => ({}) });
    document.body.appendChild(bar);
    placeToastStack(host);
    expect(host.style.getPropertyValue("--toast-bottom")).toBe("61px");
    bar.remove();
    placeToastStack(host);
    expect(host.style.getPropertyValue("--toast-bottom")).toBe("");

    const stack = toastStack();
    document.body.appendChild(bar);
    window.dispatchEvent(new Event("resize"));
    expect(stack.style.getPropertyValue("--toast-bottom")).toBe("61px");
    bar.remove();
    host.remove();
  });

  it("leaves out the bars of a tab hidden behind the open one (KAL-1018)", () => {
    // Every media question answers yes: a phone.
    setReducedMotion(true);
    const host = document.createElement("div");
    const layer = document.createElement("div");
    const header = document.createElement("header");
    header.setAttribute("data-toast-chrome", "");
    header.getBoundingClientRect = () => ({ top: 42, bottom: 97, left: 0, right: 393, width: 393, height: 55, x: 0, y: 42, toJSON: () => ({}) });
    layer.append(header);
    document.body.append(host, layer);
    placeToastStack(host);
    expect(host.style.getPropertyValue("--toast-chrome-bottom")).toBe("97px");
    layer.style.visibility = "hidden";
    placeToastStack(host);
    expect(host.style.getPropertyValue("--toast-chrome-bottom")).toBe("");
    layer.remove();
    host.remove();
  });
});
