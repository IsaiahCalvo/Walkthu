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

function setup(initialZoomMode: "fit-page" | "fit-width" | "custom") {
  const magnificationModule = {
    fitToPage: vi.fn(),
    fitToWidth: vi.fn(),
    fitToHeight: vi.fn(),
    zoomTo: vi.fn(),
  };
  const engine = { magnificationModule, getZoomValue: () => 100, goToPage: vi.fn() };
  const engineRef = { current: engine } as unknown as Parameters<typeof useEngineNavigation>[0]["engineRef"];
  const sheetRef = {
    current: { pageKeyAt: () => "f:0", pageNumberOf: () => 1 } as unknown as SheetDocument,
  } as MutableRefObject<SheetDocument | null>;
  const hook = renderHook(() =>
    useEngineNavigation({
      isActive: true,
      engineRef,
      sheetRef,
      floors: [],
      nodes: [],
      pageOrder: [],
      initialActivePageKey: null,
      initialZoomMode,
      initialZoomPct: initialZoomMode === "custom" ? 150 : null,
    }),
  );
  return { hook, magnificationModule };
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

  it("keeps a remembered custom zoom", () => {
    vi.useFakeTimers();
    const { hook, magnificationModule } = setup("custom");
    act(() => hook.result.current.onEngineDocumentLoaded());
    act(() => vi.runAllTimers());
    expect(magnificationModule.zoomTo).toHaveBeenCalledWith(150);
    expect(magnificationModule.fitToPage).not.toHaveBeenCalled();
  });
});
