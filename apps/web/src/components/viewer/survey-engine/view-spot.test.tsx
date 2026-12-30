// @vitest-environment jsdom
/** A reload comes back to the exact spot on the page, not to the top of it (KAL-1054). */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SurveyEngineHandle } from "@/vendor/survey-viewer";
import type { SheetDocument } from "./sheet-document";
import { readViewSpot, useViewSpot } from "./view-spot";

const doc = { pageNumberOf: (key: string) => (key === "f:2" ? 3 : key === "f:3" ? 4 : 0) } as unknown as SheetDocument;

/** A 1000 x 800 view on page 3 (600 x 400), whose corner sits at 200, 5000 before any scroll. */
function engineAt(scrollTop: number) {
  const scroller = document.createElement("div");
  const page = document.createElement("div");
  page.className = "survey-pdfjs-page-div";
  page.dataset.pageNumber = "3";
  scroller.append(page);
  document.body.append(scroller);
  scroller.scrollTop = scrollTop;
  const size = { page: 1 };
  scroller.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
  page.getBoundingClientRect = () =>
    new DOMRect(200 - scroller.scrollLeft, 5000 * size.page - scroller.scrollTop, 600 * size.page, 400 * size.page);
  Object.defineProperty(scroller, "scrollHeight", { get: () => 9000 * size.page });
  return { engine: { element: scroller } as unknown as SurveyEngineHandle, scroller, size };
}

const mount = (engine: SurveyEngineHandle) =>
  renderHook(() =>
    useViewSpot({
      walkthroughId: "w",
      engineRef: { current: engine },
      sheetRef: { current: doc },
      activePageKeyRef: { current: "f:2" },
    }),
  );

describe("the spot a walk was left at", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => window.setTimeout(run, 16));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    document.body.replaceChildren();
  });

  function leaveAt(scrollTop: number) {
    const { engine, scroller } = engineAt(scrollTop);
    const hook = mount(engine);
    act(() => hook.result.current.landOnSpot(engine, doc, "f:2", { refit: vi.fn(), onHeld: vi.fn() }));
    scroller.dispatchEvent(new Event("scroll"));
    act(() => vi.advanceTimersByTime(300));
    hook.unmount();
  }

  it("keeps the middle of the view once scrolling rests, and shows it after a reload", () => {
    leaveAt(4800);
    expect(readViewSpot("w")).toEqual({ pageKey: "f:2", x: 0.5, y: 0.5 });
    const { engine, scroller } = engineAt(4988);
    const onHeld = vi.fn();
    const hook = mount(engine);
    act(() => hook.result.current.landOnSpot(engine, doc, "f:2", { refit: vi.fn(), onHeld }));
    expect(scroller.scrollTop).toBe(4800);
    act(() => vi.advanceTimersByTime(1000));
    expect(onHeld).toHaveBeenCalledWith("f:2");
  });

  it("writes nothing over the spot while the walk is still opening", () => {
    leaveAt(4800);
    const { engine, scroller } = engineAt(0);
    mount(engine);
    scroller.dispatchEvent(new Event("scroll"));
    act(() => vi.advanceTimersByTime(300));
    window.dispatchEvent(new Event("pagehide"));
    expect(readViewSpot("w")?.y).toBe(0.5);
  });

  it("fits again and stays on the spot when the later pages' sizes come in", () => {
    leaveAt(4800);
    const { engine, scroller, size } = engineAt(4988);
    const refit = vi.fn();
    const hook = mount(engine);
    act(() => hook.result.current.landOnSpot(engine, doc, "f:2", { refit, onHeld: vi.fn() }));
    size.page = 2;
    act(() => vi.advanceTimersByTime(40));
    expect(refit).toHaveBeenCalledOnce();
    expect(scroller.scrollTop).toBe(10_000);
  });

  it("lets go when the person scrolls, or the app jumps somewhere else", () => {
    leaveAt(4800);
    for (const go of ["wheel", "jump"]) {
      const { engine, scroller } = engineAt(4988);
      const hook = mount(engine);
      act(() => hook.result.current.landOnSpot(engine, doc, "f:2", { refit: vi.fn(), onHeld: vi.fn() }));
      if (go === "wheel") window.dispatchEvent(new Event("wheel"));
      else hook.result.current.leaveSpot();
      scroller.scrollTop = 100;
      act(() => vi.advanceTimersByTime(1000));
      expect(scroller.scrollTop).toBe(100);
    }
  });

  it("does not use the spot of another page", () => {
    leaveAt(4800);
    const { engine, scroller } = engineAt(4988);
    const hook = mount(engine);
    act(() => hook.result.current.landOnSpot(engine, doc, "f:3", { refit: vi.fn(), onHeld: vi.fn() }));
    expect(scroller.scrollTop).toBe(4988);
  });
});
