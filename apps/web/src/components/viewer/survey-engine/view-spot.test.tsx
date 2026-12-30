// @vitest-environment jsdom
/** A reload comes back to the exact spot and zoom, in every page layout (KAL-1054). */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SurveyEngineHandle } from "@/vendor/survey-viewer";
import type { ZoomMode } from "../zoom-controls-model";
import type { SheetDocument } from "./sheet-document";
import { readViewSpot, useViewSpot } from "./view-spot";

const PAGES = ["f:0", "f:1", "f:2", "f:3"];
const sheet = (keys = PAGES) => ({ pageKeyAt: (n: number) => keys[n - 1] ?? null }) as unknown as SheetDocument;
const PLACE = { page: 3, x: 300, y: 410, fit: { scale: 0.7, w: 1000, h: 800 } };

function engineAt(place = PLACE) {
  const element = document.createElement("div");
  Object.defineProperty(element, "clientWidth", { value: 1000 });
  document.body.append(element);
  return { element, getPlace: () => place } as unknown as SurveyEngineHandle;
}

/** Grid: the counter says page 4 while page 3 is in the middle of the view. */
const mount = (engine: SurveyEngineHandle, zoomMode: ZoomMode = "fit-page", initialActivePageKey: string | null = "f:3", spread = "grid") =>
  renderHook(() =>
    useViewSpot({
      walkthroughId: "w",
      initialActivePageKey,
      engineRef: { current: engine },
      sheetRef: { current: sheet() },
      activePageKeyRef: { current: "f:3" },
      zoomModeRef: { current: zoomMode },
      rowsRef: { current: { spread, scroll: "down" } },
    }),
  );

describe("the spot a walk was left at", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    window.sessionStorage.clear();
    document.body.replaceChildren();
  });

  function leave(zoomMode: ZoomMode = "fit-page") {
    const engine = engineAt();
    const hook = mount(engine, zoomMode);
    act(() => hook.result.current.leaveSpot());
    engine.element?.dispatchEvent(new Event("scroll"));
    act(() => vi.advanceTimersByTime(300));
    hook.unmount();
  }

  it("keeps a fit with the zoom it had, and the engine opens there", () => {
    leave();
    const hook = mount(engineAt());
    expect(hook.result.current.startPlace).toEqual({ page: 3, x: 300, y: 410, mode: "fitPage", fit: PLACE.fit });
    expect(hook.result.current.openedAtSpot(sheet())).toBe(true);
    const onSettled = vi.fn();
    act(() => hook.result.current.settleAtSpot({ refit: vi.fn(), onSettled }));
    act(() => vi.advanceTimersByTime(1000));
    expect(onSettled).toHaveBeenCalledExactlyOnceWith("f:3");
  });

  it("fits at once in a window of another size, and only once the walk stands in the same one", () => {
    leave();
    for (const [height, early] of [[800, 0], [600, 1]] as const) {
      const engine = engineAt();
      Object.defineProperty(engine.element, "clientHeight", { value: height });
      const refit = vi.fn();
      const hook = mount(engine);
      act(() => hook.result.current.settleAtSpot({ refit, onSettled: vi.fn() }));
      act(() => vi.advanceTimersByTime(10));
      expect(refit).toHaveBeenCalledTimes(early);
      act(() => vi.advanceTimersByTime(1000));
      expect(refit).toHaveBeenCalledOnce();
    }
  });

  it("keeps a zoom of your own by its number", () => {
    leave("custom");
    expect(mount(engineAt(), "custom").result.current.startPlace).toEqual({ page: 3, x: 300, y: 410, mode: "manual", scale: 0.7 });
  });

  it("fits anew when the pages stand another way than they did", () => {
    leave();
    expect(mount(engineAt(), "fit-page", "f:3", "double").result.current.startPlace).toEqual({ page: 3, x: 300, y: 410, mode: "fitPage", fit: undefined });
  });

  it("writes nothing over the spot while the walk is still opening", () => {
    leave();
    const engine = engineAt({ ...PLACE, page: 1 });
    mount(engine);
    engine.element?.dispatchEvent(new Event("scroll"));
    act(() => vi.advanceTimersByTime(300));
    window.dispatchEvent(new Event("pagehide"));
    expect(readViewSpot("w")?.pageKey).toBe("f:2");
  });

  it("lets go when the person scrolls, or the app jumps somewhere else", () => {
    leave();
    for (const go of ["wheel", "jump"]) {
      const hook = mount(engineAt());
      const onSettled = vi.fn();
      act(() => hook.result.current.settleAtSpot({ refit: vi.fn(), onSettled }));
      if (go === "wheel") window.dispatchEvent(new Event("wheel"));
      else hook.result.current.leaveSpot();
      act(() => vi.advanceTimersByTime(1000));
      expect(onSettled).not.toHaveBeenCalled();
    }
  });

  it("does not use the spot for another page, or when that page has moved", () => {
    leave();
    expect(mount(engineAt(), "fit-page", "f:1").result.current.startPlace).toBeNull();
    expect(mount(engineAt()).result.current.openedAtSpot(sheet(["new", ...PAGES]))).toBe(false);
  });
});
