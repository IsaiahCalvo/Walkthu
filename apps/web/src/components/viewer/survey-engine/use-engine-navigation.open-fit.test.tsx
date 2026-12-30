// @vitest-environment jsdom
/**
 * A fresh open asks the engine for Fit page right after the document loads,
 * as Survey's PDFViewer does, so the engine remembers the view as a fit and
 * refits it when the phone's bars or a panel take their room (Lens, Dec 18).
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MutableRefObject } from "react";
import { useEngineNavigation } from "./use-engine-navigation";
import type { SheetDocument } from "./sheet-document";

function setup(initialZoomMode: "fit-page" | "fit-width" | "custom", initialActivePageKey: string | null = null) {
  const magnificationModule = {
    fitToPage: vi.fn(),
    fitToWidth: vi.fn(),
    fitToHeight: vi.fn(),
    zoomTo: vi.fn(),
  };
  const engine = { magnificationModule, getZoomValue: () => 100, goToPage: vi.fn() };
  const engineRef = { current: engine } as unknown as Parameters<typeof useEngineNavigation>[0]["engineRef"];
  const sheetRef = {
    current: { pageKeyAt: () => "f:0", pageNumberOf: () => 1, turnAt: () => 0 } as unknown as SheetDocument,
  } as MutableRefObject<SheetDocument | null>;
  const hook = renderHook(() =>
    useEngineNavigation({
      engineRef,
      sheetRef,
      floors: [],
      nodes: [],
      pageOrder: [],
      initialActivePageKey,
      initialZoomMode,
      initialZoomPct: initialZoomMode === "custom" ? 150 : null,
    }),
  );
  return { hook, magnificationModule, engine, sheetRef };
}

describe("engine opening fit", () => {
  afterEach(() => vi.useRealTimers());

  it("asks for Fit page on the next task after a fresh open", () => {
    vi.useFakeTimers();
    const { hook, magnificationModule } = setup("fit-page");
    act(() => hook.result.current.onEngineDocumentLoaded());
    expect(magnificationModule.fitToPage).not.toHaveBeenCalled();
    act(() => vi.runAllTimers());
    expect(magnificationModule.fitToPage).toHaveBeenCalledOnce();
  });

  it("leaves a zoom the user changed before the ask", () => {
    vi.useFakeTimers();
    const { hook, magnificationModule } = setup("fit-page");
    act(() => hook.result.current.onEngineDocumentLoaded());
    act(() => hook.result.current.onEngineZoomPhase("gesture-start"));
    act(() => vi.runAllTimers());
    expect(magnificationModule.fitToPage).not.toHaveBeenCalled();
  });

  it("keeps the fit when the app itself starts a zoom, and drops it for a pinch", () => {
    vi.useFakeTimers();
    const { hook } = setup("fit-page");
    act(() => hook.result.current.onEngineZoomPhase("gesture-start", "imperative"));
    expect(hook.result.current.zoomMode).toBe("fit-page");
    act(() => hook.result.current.onEngineZoomPhase("gesture-start", "pinch"));
    expect(hook.result.current.zoomMode).toBe("custom");
  });

  it("keeps a remembered custom zoom", () => {
    vi.useFakeTimers();
    const { hook, magnificationModule } = setup("custom");
    act(() => hook.result.current.onEngineDocumentLoaded());
    act(() => vi.runAllTimers());
    expect(magnificationModule.zoomTo).toHaveBeenCalledWith(150);
    expect(magnificationModule.fitToPage).not.toHaveBeenCalled();
  });

  it("fits and lands page 1 again once the engine has laid its pages out", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => window.setTimeout(run, 16));
    const { hook, engine, magnificationModule } = setup("fit-page");
    const scroller = document.createElement("div");
    Object.assign(engine, { element: scroller });
    act(() => hook.result.current.onEngineDocumentLoaded());
    act(() => vi.advanceTimersByTime(100));
    expect(magnificationModule.fitToPage).toHaveBeenCalledTimes(1);
    expect(engine.goToPage).not.toHaveBeenCalled();
    const page = document.createElement("div");
    page.className = "survey-pdfjs-page-div";
    Object.defineProperty(page, "offsetHeight", { value: 700 });
    scroller.appendChild(page);
    act(() => vi.advanceTimersByTime(100));
    expect(magnificationModule.fitToPage).toHaveBeenCalledTimes(2);
    expect(engine.goToPage).toHaveBeenCalledExactlyOnceWith(1);
    vi.unstubAllGlobals();
  });

  it("asks for the remembered zoom again once the engine has laid its pages out, unless you zoomed", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => window.setTimeout(run, 16));
    for (const [zoomed, asks] of [[false, 2], [true, 1]] as const) {
      const { hook, engine, magnificationModule } = setup("custom");
      const scroller = document.createElement("div");
      Object.assign(engine, { element: scroller });
      act(() => hook.result.current.onEngineDocumentLoaded());
      if (zoomed) act(() => hook.result.current.onEngineZoomPhase("gesture-start", "pinch"));
      const page = document.createElement("div");
      page.className = "survey-pdfjs-page-div";
      Object.defineProperty(page, "offsetHeight", { value: 700 });
      scroller.appendChild(page);
      act(() => vi.advanceTimersByTime(100));
      expect(magnificationModule.zoomTo).toHaveBeenCalledTimes(asks);
    }
    vi.unstubAllGlobals();
  });

  it("jumps to the remembered page again once the engine has laid its pages out", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => window.setTimeout(run, 16));
    const { hook, engine, sheetRef } = setup("fit-page", "f:2");
    sheetRef.current = {
      pageKeyAt: (n: number) => `f:${n - 1}`,
      pageNumberOf: (key: string) => Number(key.slice(2)) + 1,
    } as unknown as SheetDocument;
    const scroller = document.createElement("div");
    Object.assign(engine, { element: scroller });
    act(() => hook.result.current.onEngineDocumentLoaded());
    act(() => vi.advanceTimersByTime(100));
    // Nothing to scroll yet: the first jump went nowhere.
    expect(engine.goToPage).toHaveBeenCalledOnce();

    const page = document.createElement("div");
    page.className = "survey-pdfjs-page-div";
    Object.defineProperty(page, "offsetHeight", { value: 700 });
    scroller.append(page);
    act(() => vi.advanceTimersByTime(100));
    expect(engine.goToPage).toHaveBeenCalledTimes(2);
    expect(engine.goToPage).toHaveBeenLastCalledWith(3);
    vi.unstubAllGlobals();
  });

  it("comes back to the page and zoom when a page change opens a new sheet (#723)", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => window.setTimeout(run, 0));
    const doc = (keys: string[]) =>
      ({
        specs: keys.map((key) => ({ key })),
        pageKeyAt: (n: number) => keys[n - 1] ?? null,
        pageNumberOf: (key: string) => keys.indexOf(key) + 1,
        turnAt: () => 0,
      }) as unknown as SheetDocument;
    const { hook, magnificationModule, engine, sheetRef } = setup("custom");
    sheetRef.current = doc(["f:0", "f:1", "f:2"]);
    act(() => hook.result.current.onEngineDocumentLoaded());
    act(() => hook.result.current.onEnginePageChanged(3));
    act(() => vi.runAllTimers());
    magnificationModule.zoomTo.mockClear();
    engine.goToPage.mockClear();

    // The page being looked at is deleted: the engine opens the new sheet.
    act(() => hook.result.current.keepView());
    sheetRef.current = doc(["f:0", "f:1"]);
    act(() => hook.result.current.onEngineDocumentLoaded());
    act(() => vi.runAllTimers());
    expect(hook.result.current.activePageKey).toBe("f:1");
    expect(engine.goToPage).toHaveBeenLastCalledWith(2);
    expect(magnificationModule.zoomTo).toHaveBeenCalledWith(100);
    vi.unstubAllGlobals();
  });

  it("keeps the page where it was when Fit page lands late after a page change (#723)", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => window.setTimeout(run, 16));
    const doc = (keys: string[]) =>
      ({
        specs: keys.map((key) => ({ key })),
        pageKeyAt: (n: number) => keys[n - 1] ?? null,
        pageNumberOf: (key: string) => keys.indexOf(key) + 1,
        turnAt: () => 0,
      }) as unknown as SheetDocument;
    const { hook, engine, sheetRef } = setup("fit-page");
    const scroller = document.createElement("div");
    const page = document.createElement("div");
    page.className = "survey-pdfjs-page-div";
    page.dataset.pageNumber = "2";
    Object.defineProperty(page, "offsetHeight", { value: 250 });
    scroller.append(page);
    let width = 330;
    scroller.getBoundingClientRect = () => new DOMRect(0, 0, 340, 557);
    page.getBoundingClientRect = () => new DOMRect(0, 400 - scroller.scrollTop, width, 250);
    Object.assign(engine, { element: scroller });
    engine.goToPage.mockImplementation(() => {
      scroller.scrollTop = 380;
    });

    sheetRef.current = doc(["f:0", "f:1"]);
    act(() => hook.result.current.onEngineDocumentLoaded());
    act(() => hook.result.current.onEnginePageChanged(2));
    act(() => vi.runAllTimers());
    scroller.scrollTop = 300;
    act(() => hook.result.current.keepView());
    sheetRef.current = doc(["f:0", "f:1", "f:2"]);
    act(() => hook.result.current.onEngineDocumentLoaded());
    act(() => vi.advanceTimersByTime(40));
    expect(scroller.scrollTop).toBe(300);

    // The engine lays its fit out now and lands the page by itself.
    width = 329;
    scroller.scrollTop = 380;
    act(() => vi.advanceTimersByTime(400));
    expect(scroller.scrollTop).toBe(300);

    // From then on the scroll is the reader's.
    scroller.scrollTop = 120;
    act(() => vi.runAllTimers());
    expect(scroller.scrollTop).toBe(120);
    vi.unstubAllGlobals();
  });

  it("goes to the mark, the Node and the word on a page Page by page has hidden", async () => {
    // jsdom measures every box as 0, as a browser does a hidden one.
    const box = document.createElement("div");
    box.dataset.surveyEnginePage = "";
    box.dataset.pageKey = "f:0";
    Object.assign(box.style, { width: "800px", height: "400px", left: "0px", top: "0px" });
    document.body.append(box);
    const { hook, engine } = setup("fit-page");
    const focusPageRect = vi.fn((..._args: unknown[]) => true);
    Object.assign(engine, { focusPageRect, getViewerContainer: () => null });
    const nav = hook.result.current;
    await act(() => nav.handleJumpToMark("f", 0, { xPct: 0.5, yPct: 0.5, wPct: 0.25, hPct: 0.25 }));
    expect(focusPageRect).toHaveBeenLastCalledWith(1, { x: 300, y: 150, width: 150, height: 75 }, expect.anything());
    await act(() => nav.handleJumpToNode("f", 0, { xPct: 0.5, yPct: 0.5 }));
    expect(focusPageRect).toHaveBeenLastCalledWith(1, { x: 296, y: 146, width: 8, height: 8 }, expect.anything());
    const word = { id: "r", floorId: "f", pageIndex: 0, sheetKey: "f:0", bounds: { x: 400, y: 200, width: 80, height: 16 } };
    await act(() => nav.handleJumpToSearchResult(word as unknown as Parameters<typeof nav.handleJumpToSearchResult>[0]));
    expect(focusPageRect).toHaveBeenLastCalledWith(1, { x: 300, y: 150, width: 60, height: 12 }, expect.anything());
    box.remove();
  });
});
