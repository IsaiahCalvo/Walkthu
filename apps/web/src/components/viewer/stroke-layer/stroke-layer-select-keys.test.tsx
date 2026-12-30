// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { StrokeLayer } from "./stroke-layer";
import { useMarkupsSnapshot } from "../markups/markups-store";
import { setMarksHidden } from "../marks-hidden";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";

const createAnnotationAction = vi.fn();
const mutateSavedAnnotationsAction = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: (...args: unknown[]) => createAnnotationAction(...args),
  mutateSavedAnnotationsAction: (...args: unknown[]) => mutateSavedAnnotationsAction(...args),
}));

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

function rectMark(id: string, left: number, top: number, right: number, bottom: number, stackOrder?: number): AnnotationRecord {
  const ring = [
    { xPct: left, yPct: top },
    { xPct: right, yPct: top },
    { xPct: right, yPct: bottom },
    { xPct: left, yPct: bottom },
    { xPct: left, yPct: top },
  ];
  return {
    id,
    walkthrough_id: "walkthrough-1",
    floor_id: "floor-1",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: ring,
      color: "#ff0000",
      opacity: 1,
      widthPx: 2,
      shape: { kind: "rect" },
      ...(stackOrder ? { stackOrder } : {}),
    },
    revision: 1,
    updated_at: "2026-11-23T00:00:00.000Z",
  };
}

// A 36" x 24" sheet drawn 1000 x 500 px on screen (see the mocked rect).
function layer(annotations: AnnotationRecord[], activeTool: "select" | "pan" = "select") {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
      <div data-testid="viewer-viewport">
        <div data-page-key="floor-1:0" data-page-width-pt={36 * 72} data-page-height-pt={24 * 72} />
        <StrokeLayer
          walkthroughId="walkthrough-1"
          floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
          pageCount={{ "floor-1": 1 }}
          activeTool={activeTool}
          annotationsByPage={{ "floor-1:0": annotations }}
        />
      </div>
    </ViewerActiveStateProvider>
  );
}

const hitOf = (id: string) => document.querySelector(`[data-stroke-hit-segment^="${id}"]`)!;
const click = (target: Element, init: Record<string, unknown> = {}) => {
  fireEvent.pointerDown(target, { pointerId: 1, button: 0, clientX: 200, clientY: 100, ...init });
  fireEvent.pointerUp(target, { pointerId: 1, clientX: 200, clientY: 100, ...init });
};

describe("StrokeLayer picking keys (Survey's)", () => {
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
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, right: 1_000, bottom: 500, width: 1_000, height: 500, x: 0, y: 0, toJSON: () => ({}),
    });
    mutateSavedAnnotationsAction.mockImplementation(async (input: { operations: Array<{ annotationId: string }> }) => ({
      ok: true,
      annotations: input.operations.map((operation) => ({
        id: operation.annotationId,
        revision: 2,
        updatedAt: "2026-11-23T00:00:01.000Z",
      })),
    }));
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  // Picking opens the tool row, which slides the page under a still pointer:
  // the browser then sends the click to the page, not to the mark.
  it("keeps the pick when the page moves under the press, and drops it on a real click on bare page", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3)]));
    const picks = renderHook(() => useMarkupsSnapshot("walkthrough-1")).result;
    const page = document.querySelector("[data-stroke-layer-page]")!;
    fireEvent.pointerDown(hitOf(A), { pointerId: 1, button: 0, clientX: 200, clientY: 100 });
    fireEvent.pointerUp(page, { pointerId: 1, clientX: 200, clientY: 100 });
    fireEvent.click(page);
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A])));
    fireEvent.pointerDown(page, { pointerId: 2, button: 0, clientX: 800, clientY: 400 });
    fireEvent.pointerUp(page, { pointerId: 2, clientX: 800, clientY: 400 });
    fireEvent.click(page);
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set()));
  });

  // The first finger of a pinch lands on a mark; the engine then cancels it
  // (edit-cancel-on-pinch.ts).
  it("a pinch that starts on a mark leaves the pick as it was", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3), rectMark(B, 0.5, 0.1, 0.7, 0.3)]));
    const picks = renderHook(() => useMarkupsSnapshot("walkthrough-1")).result;
    const touch = { button: 0, pointerType: "touch", clientX: 200, clientY: 100 };
    fireEvent.pointerDown(hitOf(A), { ...touch, pointerId: 1 });
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A])));
    fireEvent.pointerCancel(hitOf(A), { ...touch, pointerId: 1 });
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set()));

    click(hitOf(B), { ...touch, pointerId: 2 });
    fireEvent.pointerDown(hitOf(A), { ...touch, pointerId: 3 });
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A])));
    fireEvent.pointerCancel(hitOf(A), { ...touch, pointerId: 3 });
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([B])));
  });

  // A resize or a turn ends with the lift on bare page, and the browser sends
  // the click there.
  it("keeps the pick after a drag on a handle", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3)]));
    const picks = renderHook(() => useMarkupsSnapshot("walkthrough-1")).result;
    const page = document.querySelector("[data-stroke-layer-page]")!;
    click(hitOf(A));
    fireEvent.click(page);
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A])));
    const handle = document.querySelector("[data-selection-handle]")!;
    fireEvent.pointerDown(handle, { pointerId: 2, button: 0, clientX: 100, clientY: 50 });
    fireEvent.pointerUp(page, { pointerId: 2, clientX: 60, clientY: 30 });
    fireEvent.click(page);
    await act(async () => {});
    expect(picks.current.selectedIds).toEqual(new Set([A]));
  });

  it("shows every copy at once and picks the copies, not the marks they came from", async () => {
    const saves: Array<() => void> = [];
    createAnnotationAction.mockImplementation(
      (input: { annotationId: string; stroke: unknown; pageIndex: number; floorId: string; kind: string }) =>
        new Promise((resolve) =>
          saves.push(() =>
            resolve({
              ok: true,
              annotation: {
                id: input.annotationId,
                walkthroughId: "walkthrough-1",
                floorId: input.floorId,
                pageIndex: input.pageIndex,
                kind: input.kind,
                stroke: input.stroke,
                revision: 1,
                updatedAt: "2026-11-23T00:00:01.000Z",
              },
            }),
          ),
        ),
    );
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3), rectMark(B, 0.5, 0.5, 0.7, 0.7)]));
    const picks = renderHook(() => useMarkupsSnapshot("walkthrough-1")).result;
    click(hitOf(A));
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A])));
    click(hitOf(B), { shiftKey: true, clientX: 600, clientY: 300 });
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A, B])));
    fireEvent.keyDown(window, { key: "d", code: "KeyD", ctrlKey: true });
    // Neither copy is saved yet, and both are drawn and picked.
    await waitFor(() => expect(document.querySelectorAll('[data-annotation-id^="optimistic-"]').length).toBe(2));
    await waitFor(() => expect(picks.current.selectedIds.size).toBe(2));
    expect(picks.current.selectedIds.has(A)).toBe(false);
    await act(async () => saves.shift()!());
    await waitFor(() => expect(saves.length).toBe(1));
    await act(async () => saves.shift()!());
    const made = createAnnotationAction.mock.calls.map(([input]) => input.annotationId);
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set(made)));
  });

  it("drops the pick on Escape, but not while a box is being typed in", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3)]));
    const picks = renderHook(() => useMarkupsSnapshot("walkthrough-1")).result;
    click(hitOf(A));
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A])));
    const field = document.body.appendChild(document.createElement("input"));
    fireEvent.keyDown(field, { key: "Escape" });
    field.remove();
    await act(async () => {});
    expect(picks.current.selectedIds).toEqual(new Set([A]));
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set()));
  });

  it("shows an icon on every row of the mark menu", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3), rectMark(B, 0.5, 0.5, 0.7, 0.7)]));
    const picks = renderHook(() => useMarkupsSnapshot("walkthrough-1")).result;
    click(hitOf(A));
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A])));
    click(hitOf(B), { shiftKey: true, clientX: 600, clientY: 300 });
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A, B])));
    fireEvent.contextMenu(document.querySelector('[data-page-key="floor-1:0"]')!, { clientX: 600, clientY: 300 });
    const rows = await waitFor(() => {
      const found = [...document.querySelectorAll('[role="menu"][aria-label="2 annotations"] [role="menuitem"]')];
      expect(found.length).toBeGreaterThan(5);
      return found;
    });
    // Survey's rows, in its order; the first five are the icon row.
    expect(rows.slice(0, 5).map((row) => row.getAttribute("aria-label"))).toEqual(["Duplicate", "Cut", "Copy", "Paste", "Delete"]);
    expect(rows.slice(5).map((row) => row.textContent)).toEqual([
      "Copy format", "Paste format", "Save to library", "Flip", "Edit subject", "Edit note", "Dock bar to bottom",
      "Group", "Lock", "Align", "Arrange",
    ]);
    expect(rows.filter((row) => !row.querySelector("svg")).map((row) => row.textContent)).toEqual([]);
  });

  it("pastes in place at the marks' own spots, picks every mark, and unlocks them, from the page menu", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3), { ...rectMark(B, 0.5, 0.5, 0.7, 0.7), stroke: { ...rectMark(B, 0.5, 0.5, 0.7, 0.7).stroke, locked: true } }]));
    const picks = renderHook(() => useMarkupsSnapshot("walkthrough-1")).result;
    const pageEl = document.querySelector('[data-page-key="floor-1:0"]')!;
    const pageRow = async (name: string, group?: string) => {
      // jsdom's pick frame covers the page: let go of the pick to reach it.
      fireEvent.keyDown(document.body, { key: "Escape" });
      await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set()));
      fireEvent.contextMenu(pageEl, { clientX: 900, clientY: 450 });
      const find = (label: string) => waitFor(() => {
        const row = [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent === label);
        expect(row).toBeTruthy();
        return row!;
      });
      if (group) fireEvent.click(await find(group));
      fireEvent.click(await find(name));
    };
    await pageRow("Marks on this page", "Select all");
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A, B])));

    await pageRow("Unlock all");
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    const [unlocked] = mutateSavedAnnotationsAction.mock.calls[0]![0].operations;
    expect(unlocked).toMatchObject({ annotationId: B });
    expect(unlocked.stroke.locked).toBeUndefined();

    click(hitOf(A));
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A])));
    fireEvent.keyDown(window, { key: "c", code: "KeyC", ctrlKey: true });
    await pageRow("Paste in place");
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    expect(createAnnotationAction.mock.calls[0]![0].stroke.points[0]).toMatchObject({ xPct: 0.1, yPct: 0.1 });
  });

  it("opens the page menu for a mouse on a tablet, whose page view holds back the browser's menu", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3)]));
    const pageEl = document.querySelector('[data-page-key="floor-1:0"]')!;
    const holdBack = (event: Event) => event.preventDefault();
    window.addEventListener("contextmenu", holdBack, true);
    const press = (pointerType: string) => {
      const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 800, clientY: 400 });
      Object.defineProperty(event, "pointerType", { value: pointerType });
      fireEvent(pageEl, event);
    };
    press("pen");
    expect(document.querySelector('[role="menu"]')).toBeNull();
    press("mouse");
    await waitFor(() => expect(document.querySelector('[role="menu"][aria-label="Page"]')).not.toBeNull());
    window.removeEventListener("contextmenu", holdBack, true);
  });

  it("opens the page menu under Pan by a right click and by a held finger, and the mark's menu on a mark", async () => {
    // jsdom draws no canvas: a point in a mark's bounds counts as on it.
    vi.stubGlobal("Path2D", class {});
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      isPointInPath: () => true,
      isPointInStroke: () => true,
    } as unknown as CanvasRenderingContext2D);
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3)], "pan"));
    const pageEl = document.querySelector('[data-page-key="floor-1:0"]')!;
    const picks = renderHook(() => useMarkupsSnapshot("walkthrough-1")).result;
    const pageMenu = () => document.querySelector('[role="menu"][aria-label="Page"]');
    fireEvent.contextMenu(pageEl, { clientX: 800, clientY: 400 });
    await waitFor(() => expect(pageMenu()).not.toBeNull());
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(pageMenu()).toBeNull());

    // The page view stops a Pan press, so the hold must be read before it.
    pageEl.addEventListener("pointerdown", (event) => event.stopPropagation());
    vi.useFakeTimers();
    const finger = { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, clientX: 800, clientY: 400 };
    fireEvent.pointerDown(pageEl, finger);
    fireEvent.pointerMove(pageEl, { ...finger, clientY: 430 });
    act(() => void vi.advanceTimersByTime(500));
    expect(pageMenu()).toBeNull();
    fireEvent.pointerUp(pageEl, finger);
    fireEvent.pointerDown(pageEl, finger);
    act(() => void vi.advanceTimersByTime(500));
    vi.useRealTimers();
    await waitFor(() => expect(pageMenu()).not.toBeNull());
    fireEvent.pointerUp(pageEl, finger);
    fireEvent.keyDown(window, { key: "Escape" });

    fireEvent.contextMenu(pageEl, { clientX: 200, clientY: 50 });
    await waitFor(() => expect(document.querySelector('[role="menu"][aria-label="Annotation"]')).not.toBeNull());
    // Survey: a right click under Pan leaves the pick alone.
    expect(picks.current.selectedIds).toEqual(new Set());
  });

  it("gives the pick's menu in the gap between two picked marks, and lets go of them on bare page", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3), rectMark(B, 0.5, 0.5, 0.7, 0.7)]));
    const pageEl = document.querySelector('[data-page-key="floor-1:0"]')!;
    const picks = renderHook(() => useMarkupsSnapshot("walkthrough-1")).result;
    click(hitOf(A));
    click(hitOf(B), { shiftKey: true });
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A, B])));
    const frame = await waitFor(() => {
      const found = document.querySelector("[data-stroke-group-selection] rect");
      expect(found).not.toBeNull();
      return found!;
    });
    vi.spyOn(frame, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 50, 600, 300));
    fireEvent.contextMenu(pageEl, { clientX: 400, clientY: 200 });
    await waitFor(() => expect(document.querySelector('[role="menu"][aria-label="2 annotations"]')).not.toBeNull());
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.contextMenu(pageEl, { clientX: 900, clientY: 450 });
    await waitFor(() => expect(document.querySelector('[role="menu"][aria-label="Page"]')).not.toBeNull());
    expect(picks.current.selectedIds).toEqual(new Set());
  });

  it("adds a mark to the pick with Shift-click and takes it out with Alt-click", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3), rectMark(B, 0.5, 0.5, 0.7, 0.7)]));
    const picks = renderHook(() => useMarkupsSnapshot("walkthrough-1")).result;
    await waitFor(() => expect(hitOf(A)).not.toBeNull());
    click(hitOf(A));
    click(hitOf(B), { shiftKey: true });
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([A, B])));
    click(hitOf(A), { altKey: true });
    await waitFor(() => expect(picks.current.selectedIds).toEqual(new Set([B])));
  });

  it("suite-match: hiding every mark drops the pick (Survey's Hide marks)", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3)]));
    await waitFor(() => expect(hitOf(A)).not.toBeNull());
    click(hitOf(A));
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")).not.toBeNull());
    act(() => setMarksHidden(true));
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")).toBeNull());
    act(() => setMarksHidden(false));
  });

  it("nudges the pick with the arrow keys and saves the burst once", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3)]));
    await waitFor(() => expect(hitOf(A)).not.toBeNull());
    click(hitOf(A));
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")).not.toBeNull());
    vi.useFakeTimers();
    for (let i = 0; i < 2; i += 1) {
      fireEvent.keyDown(window, { key: "ArrowRight", shiftKey: true });
      fireEvent.keyUp(window, { key: "ArrowRight", shiftKey: true });
    }
    fireEvent.keyDown(window, { key: "ArrowDown" });
    fireEvent.keyUp(window, { key: "ArrowDown" });
    expect(mutateSavedAnnotationsAction).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    vi.useRealTimers();
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    const operation = mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0];
    expect(operation.stroke.points[0].xPct).toBeCloseTo(0.1 + 20 / (36 * 72), 5);
    expect(operation.stroke.points[0].yPct).toBeCloseTo(0.1 + 1 / (24 * 72), 5);
  });

  it("brings a picked mark over the next mark it overlaps with Ctrl+]", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.3, 0.3, 1), rectMark(B, 0.2, 0.2, 0.7, 0.7, 2), rectMark("33333333-3333-4333-8333-333333333333", 0.4, 0.1, 0.45, 0.2, 3)]));
    await waitFor(() => expect(hitOf(A)).not.toBeNull());
    click(hitOf(A));
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")).not.toBeNull());
    fireEvent.keyDown(window, { key: "]", code: "BracketRight", ctrlKey: true });
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    const operation = mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0];
    expect(operation.annotationId).toBe(A);
    expect(operation.stroke.stackOrder).toBe(2.5);
  });

  it("opens the Annotation context menu from right-click inside a selected rectangle and from the quick bar More button (#489)", async () => {
    render(layer([rectMark(A, 0.1, 0.1, 0.5, 0.5)]));
    await waitFor(() => expect(hitOf(A)).not.toBeNull());
    click(hitOf(A));
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")).not.toBeNull());

    // 1. Right-click inside the hollow rectangle's selection frame (on the page element)
    // opens the Annotation context menu rather than falling through to the Page menu.
    const pageEl = document.querySelector('[data-page-key="floor-1:0"]')!;
    fireEvent.contextMenu(pageEl, { clientX: 300, clientY: 150 });
    await waitFor(() => {
      const menu = document.querySelector('[role="menu"][aria-label="Annotation"]') as HTMLElement | null;
      expect(menu).not.toBeNull();
      expect(menu!.style.visibility).toBe("visible");
    });

    // Close menu with Escape.
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(document.querySelector('[role="menu"][aria-label="Annotation"]')).toBeNull();
    });

    // 2. Clicking More (⋮) on SelectionQuickBar opens the same Annotation context menu.
    const moreBtn = document.querySelector('button[aria-label="More"]') as HTMLButtonElement | null;
    expect(moreBtn).not.toBeNull();
    fireEvent.click(moreBtn!);
    await waitFor(() => {
      const menu = document.querySelector('[role="menu"][aria-label="Annotation"]') as HTMLElement | null;
      expect(menu).not.toBeNull();
      expect(menu!.style.visibility).toBe("visible");
    });
    // Mark remains selected while the menu is open.
    expect(document.querySelector("[data-stroke-selection]")?.getAttribute("data-stroke-selection")).toBe(A);
  });
});
