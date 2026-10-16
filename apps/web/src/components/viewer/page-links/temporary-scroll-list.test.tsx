// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TemporaryScrollList } from "./temporary-scroll-list";

const observers: Array<{ callback: ResizeObserverCallback; disconnect: ReturnType<typeof vi.fn> }> = [];
let reducedMotion = false;

beforeEach(() => {
  vi.useFakeTimers();
  observers.length = 0;
  reducedMotion = false;
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: reducedMotion,
    addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.stubGlobal("ResizeObserver", class {
    callback: ResizeObserverCallback;
    disconnect = vi.fn();
    observe = vi.fn();
    constructor(callback: ResizeObserverCallback) { this.callback = callback; observers.push(this); }
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

function renderList(height = 800, width = 300) {
  const result = render(<TemporaryScrollList aria-label="Available pages" className="custom-list" style={{ height: 200 }}>
    <button>One page</button>
  </TemporaryScrollList>);
  const viewport = screen.getByRole("region", { name: "Available pages" });
  Object.defineProperties(viewport, {
    clientHeight: { value: 200, configurable: true },
    scrollHeight: { value: height, configurable: true },
    clientWidth: { value: 300, configurable: true },
    scrollWidth: { value: width, configurable: true },
    scrollTop: { value: 0, configurable: true, writable: true },
    scrollLeft: { value: 0, configurable: true, writable: true },
  });
  const vertical = result.container.querySelector<HTMLSpanElement>('[data-scroll-thumb="vertical"]')!;
  const horizontal = result.container.querySelector<HTMLSpanElement>('[data-scroll-thumb="horizontal"]')!;
  return { ...result, viewport, vertical, horizontal };
}

describe("TemporaryScrollList", () => {
  it("does not wake on mount, focus, hover, resize or a fitting list", () => {
    const { viewport, vertical, horizontal } = renderList(202, 302);
    fireEvent.focus(viewport);
    fireEvent.mouseEnter(viewport);
    fireEvent(window, new Event("resize"));
    fireEvent.scroll(viewport);
    expect(vertical.hidden).toBe(true);
    expect(horizontal.hidden).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("shows only overflowing axes on scroll with aria-hidden, non-layout hints", () => {
    const { viewport, vertical, horizontal, container } = renderList();
    expect(vertical.hidden).toBe(true);
    fireEvent.scroll(viewport);
    expect(vertical.hidden).toBe(false);
    expect(vertical.getAttribute("aria-hidden")).toBe("true");
    expect(vertical.style.height).toBe("49px");
    expect(vertical.style.opacity).toBe("1");
    expect(horizontal.hidden).toBe(true);
    expect(container.firstElementChild?.classList.contains("custom-list")).toBe(true);
    expect((container.firstElementChild as HTMLElement).style.height).toBe("200px");
    expect(viewport.contains(vertical)).toBe(false);
  });

  it("holds 600ms after the final scroll then fades for 200ms", () => {
    const { viewport, vertical } = renderList();
    fireEvent.scroll(viewport);
    act(() => vi.advanceTimersByTime(500));
    fireEvent.scroll(viewport);
    act(() => vi.advanceTimersByTime(599));
    expect(vertical.dataset.state).toBe("visible");
    act(() => vi.advanceTimersByTime(1));
    expect(vertical.dataset.state).toBe("fading");
    expect(vertical.style.opacity).toBe("0");
    expect(vertical.hidden).toBe(false);
    act(() => vi.advanceTimersByTime(200));
    expect(vertical.hidden).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reawakens during a fade and clamps offset after overscroll", () => {
    const { viewport, vertical } = renderList();
    viewport.scrollTop = 10000;
    fireEvent.scroll(viewport);
    expect(vertical.style.top).toBe("149px");
    act(() => vi.advanceTimersByTime(650));
    viewport.scrollTop = -100;
    fireEvent.scroll(viewport);
    expect(vertical.style.top).toBe("2px");
    expect(vertical.dataset.state).toBe("visible");
    expect(vertical.style.transition).toBe("none");
  });

  it("can show a horizontal hint independently", () => {
    const { viewport, vertical, horizontal } = renderList(200, 900);
    viewport.scrollLeft = 600;
    fireEvent.scroll(viewport);
    expect(vertical.hidden).toBe(true);
    expect(horizontal.hidden).toBe(false);
    expect(parseFloat(horizontal.style.width)).toBeCloseTo(296/3);
    expect(parseFloat(horizontal.style.left)).toBeCloseTo(2 + 296 - 296/3);
  });

  it("hides immediately when resized or content now fits, without waking again", () => {
    const { viewport, vertical } = renderList();
    fireEvent.scroll(viewport);
    act(() => observers[0].callback([], {} as ResizeObserver));
    expect(vertical.hidden).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    Object.defineProperty(viewport, "scrollHeight", { value: 200, configurable: true });
    fireEvent.scroll(viewport);
    expect(vertical.hidden).toBe(true);
  });

  it("hides on child-content mutations without leaving stale overlays", async () => {
    const { viewport, vertical } = renderList();
    fireEvent.scroll(viewport);
    await act(async () => { screen.getByRole("button").textContent = "Changed page"; await Promise.resolve(); });
    expect(vertical.hidden).toBe(true);
  });

  it("skips fading when reduced motion is requested", () => {
    reducedMotion = true;
    const { viewport, vertical } = renderList();
    fireEvent.scroll(viewport);
    act(() => vi.advanceTimersByTime(600));
    expect(vertical.hidden).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("disconnects observers and clears timers when removed during active scrolling", () => {
    const { viewport, unmount } = renderList();
    fireEvent.scroll(viewport);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(observers[0].disconnect).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    expect(document.querySelector('[data-scroll-thumb]')).toBeNull();
  });

  it("cleans up when removed mid-fade without a delayed orphan callback", () => {
    const { viewport, vertical, unmount } = renderList();
    fireEvent.scroll(viewport);
    act(() => vi.advanceTimersByTime(650));
    expect(vertical.dataset.state).toBe("fading");
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    act(() => vi.advanceTimersByTime(1000));
    expect(document.querySelector('[data-scroll-thumb]')).toBeNull();
  });
});
