// @vitest-environment jsdom
/**
 * #678: the "No scale set" chip is Survey's (PDFViewer .measure-no-scale-chip):
 * one chip in the window, fixed above the bottom edge at the window's own
 * size, for the viewer's current page only, never drawn inside a zoomed page
 * where the tool bar could cover it.
 */
import { createRef } from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrokeLayer } from "./stroke-layer";
import { ViewerActiveStateProvider } from "../viewer-active-state";

vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: vi.fn(),
  deleteAnnotationAction: vi.fn(),
  mutateSavedAnnotationsAction: vi.fn(),
  updateAnnotationAction: vi.fn(),
}));

function viewer(activePageKey: string | null) {
  const viewportRef = createRef<HTMLDivElement>();
  const ui = (
    <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
      <div ref={viewportRef} data-testid="viewer-viewport" data-active-page-key={activePageKey ?? undefined}>
        <div data-page-key="floor-1:0" data-page-width-pt={36 * 72} data-page-height-pt={24 * 72} />
        <div data-page-key="floor-1:1" data-page-width-pt={36 * 72} data-page-height-pt={24 * 72} />
        <StrokeLayer
          viewportRef={viewportRef}
          walkthroughId="walkthrough-1"
          floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
          pageCount={{ "floor-1": 2 }}
          activeTool="measure-length"
          annotationsByPage={{}}
        />
      </div>
    </ViewerActiveStateProvider>
  );
  return { ui, viewportRef };
}

describe("No scale set chip (#678)", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
        }
        disconnect() {}
      },
    );
    vi.stubGlobal("CSS", { escape: (value: string) => value });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows one fixed chip on the body for the current page, and follows it", async () => {
    const { ui, viewportRef } = viewer("floor-1:1");
    render(ui);
    await waitFor(() => expect(document.querySelectorAll("[data-measure-scale-chip]")).toHaveLength(1));
    const chip = document.querySelector<HTMLElement>("[data-measure-scale-chip]")!;
    expect(chip.parentElement).toBe(document.body);
    expect(chip.className).toContain("fixed");
    expect(chip.className).toContain("bottom-[calc(env(safe-area-inset-bottom,0px)+72px)]");
    // A phone: over the pinned tools, under a sheet (phone-sheet.css, 94).
    expect(chip.className).toContain("phone:bottom-[calc(var(--phone-dock-bar,46px)+57px)]");
    expect(chip.className).toContain("phone:z-[90]");
    expect(chip.className).toContain("text-[13px]");
    expect(chip.textContent).toContain("No scale set. Lengths read 1:1.");
    expect(chip.getAttribute("data-measure-scale-chip")).toBe("floor-1:1");

    act(() => viewportRef.current!.setAttribute("data-active-page-key", "floor-1:0"));
    await waitFor(() =>
      expect(
        [...document.querySelectorAll("[data-measure-scale-chip]")].map((node) => node.getAttribute("data-measure-scale-chip")),
      ).toEqual(["floor-1:0"]),
    );
  });
});
