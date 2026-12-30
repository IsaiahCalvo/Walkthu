// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { STAMP_FONT_PX } from "@/lib/stamp-layout";
import { STAMP_COLOR, setPickedStamp } from "./stamp-tool";
import { StrokeLayer } from "./stroke-layer";
import { listPendingMarks } from "./stroke-outbox";
import { HOLD_TO_SHAPE_MS } from "./hold-to-shape";
import { registerTextPage, resetTextPages } from "../text-highlight/page-text-registry";
import { useMarkupsSnapshot } from "../markups/markups-store";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { mutateSavedAnnotationsAction } from "@/app/actions/annotation-actions";
import type { CanonicalAnnotationMutation } from "@/lib/annotation-mutation";
import { ViewerHistoryProvider } from "../viewer-history";
import { ViewerToolbar } from "../viewer-toolbar";

const createAnnotationAction = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: (...args: unknown[]) => createAnnotationAction(...args),
  mutateSavedAnnotationsAction: vi.fn(),
}));

describe("StrokeLayer shapes", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          this.callback(
            [{ isIntersecting: true, target } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
        }
        disconnect() {}
      },
    );
    vi.stubGlobal("CSS", { escape: (value: string) => value });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 1_000,
      bottom: 500,
      width: 1_000,
      height: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    createAnnotationAction.mockResolvedValue({
      ok: true,
      annotation: {
        id: "11111111-1111-4111-8111-111111111111",
        walkthroughId: "walkthrough-1",
        floorId: "floor-1",
        pageIndex: 0,
        kind: "pen",
        stroke: {
          points: [
            { xPct: 0.1, yPct: 0.2 },
            { xPct: 0.8, yPct: 0.7 },
          ],
          geometry: {
            type: "centerline",
            segments: [[
              { xPct: 0.1, yPct: 0.2 },
              { xPct: 0.8, yPct: 0.7 },
            ]],
          },
          color: "#000000",
          opacity: 1,
          widthPx: 2,
        },
        revision: 1,
        updatedAt: "2026-07-14T00:00:00.000Z",
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ["window blur", false],
    ["window blur", true],
    ["tool switch", false],
    ["tool switch", true],
  ] as const)("clears hold-to-shape on %s (preview already shown: %s)", async (interrupt, shown) => {
    const viewer = (tool: "pen" | "highlighter") => (
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool={tool}
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>
    );
    const { container, rerender } = render(viewer("pen"));
    const svg = await waitFor(() => {
      const element = container.querySelector('[data-stroke-layer-page="floor-1:0"]');
      expect(element).not.toBeNull();
      return element!;
    });
    vi.useFakeTimers();
    const move = (clientX: number) =>
      fireEvent.pointerMove(svg, { pointerId: 4, pointerType: "mouse", clientX, clientY: 100 });
    const preview = () => container.querySelector("[data-smart-ink-preview]");
    fireEvent.pointerDown(svg, { pointerId: 4, pointerType: "mouse", clientX: 100, clientY: 100 });
    for (let x = 110; x <= 200; x += 10) move(x);
    if (shown) {
      act(() => vi.advanceTimersByTime(HOLD_TO_SHAPE_MS));
      expect(preview()).not.toBeNull();
    }

    if (interrupt === "window blur") fireEvent(window, new Event("blur"));
    else rerender(viewer("highlighter"));

    expect(preview()).toBeNull();
    act(() => vi.advanceTimersByTime(HOLD_TO_SHAPE_MS));
    expect(preview()).toBeNull();
    move(220);
    act(() => vi.advanceTimersByTime(HOLD_TO_SHAPE_MS));
    expect(preview()).toBeNull();
  });

  it("keeps a held shape after the snap: the line pivots on its start to the pen (Drawboard)", async () => {
    const { container } = render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool="pen"
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>,
    );
    const svg = await waitFor(() => {
      const element = container.querySelector('[data-stroke-layer-page="floor-1:0"]');
      expect(element).not.toBeNull();
      return element!;
    });
    vi.useFakeTimers();
    const move = (clientX: number, clientY: number) =>
      fireEvent.pointerMove(svg, { pointerId: 5, pointerType: "mouse", clientX, clientY });
    const preview = () => container.querySelector("[data-smart-ink-preview]");
    fireEvent.pointerDown(svg, { pointerId: 5, pointerType: "mouse", clientX: 100, clientY: 100 });
    for (let x = 110; x <= 300; x += 10) move(x, 100);
    act(() => vi.advanceTimersByTime(HOLD_TO_SHAPE_MS));
    expect(preview()?.getAttribute("data-smart-ink-preview")).toBe("line");
    for (let y = 120; y <= 300; y += 20) move(300, y);
    expect(preview()?.getAttribute("data-smart-ink-preview")).toBe("line");
    const ends = (preview()?.getAttribute("d") ?? "").match(/[\d.]+/g)!.map(Number);
    expect(ends.map((n) => Math.round(n))).toEqual([100, 100, 300, 300]);
    vi.useRealTimers();
    fireEvent.pointerUp(svg, { pointerId: 5, pointerType: "mouse", clientX: 300, clientY: 300 });
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const saved = JSON.stringify(createAnnotationAction.mock.calls[0]);
    expect(saved).toContain('"kind":"line"');
    expect(saved).toMatch(/"xPct":0\.3,"yPct":0\.6/);
  });

  it("draws an arrow as Survey does: a line whose end wears an open arrow", async () => {
    render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walkthrough-1", isActive: true }}
      >
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[
              {
                id: "floor-1",
                name: "Floor 1",
                level_index: 0,
                active_asset_id: null,
                floor_assets: [],
              },
            ]}
            pageCount={{ "floor-1": 1 }}
            activeTool="shape-arrow"
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>,
    );

    const svg = await waitFor(() => {
      const element = document.querySelector<SVGSVGElement>(
        '[data-stroke-layer-page="floor-1:0"]',
      );
      expect(element).not.toBeNull();
      return element!;
    });
    fireEvent.pointerDown(svg, { pointerId: 4, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(svg, { pointerId: 4, clientX: 800, clientY: 350 });
    expect(document.querySelector('[data-live-shape="shape-arrow"]')).not.toBeNull();
    fireEvent.pointerUp(svg, { pointerId: 4, clientX: 800, clientY: 350 });

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const input = createAnnotationAction.mock.calls[0]![0];
    expect(input.kind).toBe("pen");
    expect(input.stroke.shape).toEqual({ kind: "line", arrowheadStyle: "vShape" });
    expect(input.stroke.geometry.type).toBe("centerline");
    expect(input.stroke.geometry.segments).toHaveLength(1);
    expect(input.stroke.points).toEqual(input.stroke.geometry.segments[0]);
  });

  it.each(["keep", "blank", "other", "both", "refused"] as const)(
    "picks a line before create settles and respects the next selection (%s)",
    async (nextPick) => {
      let finishCreate!: (value: unknown) => void;
      createAnnotationAction.mockImplementationOnce(() => new Promise((resolve) => { finishCreate = resolve; }));
      const walkthroughId = "walkthrough-1";
      const existing = {
        id: "22222222-2222-4222-8222-222222222222", walkthrough_id: walkthroughId, floor_id: "floor-1",
        pageIndex: 0, kind: "pen" as const, revision: 1, updated_at: "2026-11-19T00:00:00Z",
        stroke: { points: [{ xPct: .1, yPct: .6 }, { xPct: .7, yPct: .6 }], color: "#000000", widthPx: 2, opacity: 1 },
      };
      vi.stubGlobal("fetch", vi.fn(async () => Response.json({ annotations: [existing] })));
      const layer = (tool: "select" | "shape-line") => (
        <ViewerActiveStateProvider value={{ walkthroughId, isActive: true }}>
          <div data-testid="viewer-viewport">
            <div data-page-key="floor-1:0" />
            <StrokeLayer walkthroughId={walkthroughId} floors={[{
              id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [],
            }]} pageCount={{ "floor-1": 1 }} activeTool={tool} annotationsByPage={{ "floor-1:0": [existing] }} />
          </div>
        </ViewerActiveStateProvider>
      );
      const { rerender } = render(layer("shape-line"));
      const picks = renderHook(() => useMarkupsSnapshot(walkthroughId)).result;
      const svg = document.querySelector("[data-stroke-layer-page]")!;
      fireEvent.pointerDown(svg, { pointerId: 1, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(svg, { pointerId: 1, clientX: 700, clientY: 100 });
      fireEvent.pointerUp(svg, { pointerId: 1, clientX: 700, clientY: 100 });
      await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
      const input = createAnnotationAction.mock.calls[0]![0];
      rerender(layer("select"));
      const hit = document.querySelector('[data-stroke-hit-segment^="optimistic-"]');
      expect(hit).not.toBeNull();
      fireEvent.pointerDown(hit!, { pointerId: 2, button: 0, clientX: 400, clientY: 100 });
      fireEvent.pointerUp(hit!, { pointerId: 2, clientX: 400, clientY: 100 });
      const selected = () => document.querySelector("[data-stroke-selection]")?.getAttribute("data-stroke-selection");
      const pendingId = selected()!;
      expect(pendingId).toMatch(/^optimistic-/);
      const handles = document.querySelectorAll("[data-selection-handle]");
      expect(handles).toHaveLength(3);
      fireEvent.pointerDown(handles[0]!, { pointerId: 3, button: 0, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(svg, { pointerId: 3, clientX: 120, clientY: 110 });
      expect(document.querySelector("[data-stroke-selection]")?.getAttribute("data-selection-gesture")).toBe("true");
      fireEvent.pointerUp(svg, { pointerId: 3, clientX: 120, clientY: 110 });
      const pendingPaint = () => document.querySelector(`[data-annotation-id="${pendingId}"]`)?.getAttribute("d");
      expect(pendingPaint()).toContain("M 120 110");
      expect(mutateSavedAnnotationsAction).not.toHaveBeenCalled();
      if (nextPick !== "refused") {
        vi.mocked(mutateSavedAnnotationsAction).mockImplementationOnce(async (request) => {
          const { operations, mutationId } = request as CanonicalAnnotationMutation;
          return {
            ok: true,
            mutationId,
            annotations: operations.map((op) => ({
              id: op.annotationId,
              revision: 2,
              updatedAt: existing.updated_at,
              deletedAt: null,
              stroke: op.type === "update" ? op.stroke : undefined,
            })),
          };
        });
      }
      if (nextPick === "other") {
        fireEvent.pointerDown(document.querySelector(`[data-stroke-hit-segment^="${existing.id}"]`)!, {
          pointerId: 4, button: 0, clientX: 400, clientY: 300,
        });
      } else if (nextPick === "blank" || nextPick === "both") {
        act(() => dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
          walkthroughId, annotationIds: nextPick === "both" ? [pendingId, existing.id] : [],
        }));
      }
      act(() => finishCreate(nextPick === "refused" ? { ok: false, reason: "Invalid mark" } : {
        ok: true, annotation: { ...input, id: input.annotationId, updatedAt: existing.updated_at, revision: 1 },
      }));
      await waitFor(() => expect(document.querySelector('[data-stroke-hit-segment^="optimistic-"]')).toBeNull());
      if (nextPick === "keep") {
        expect(selected()).toBe(input.annotationId);
        expect(document.querySelectorAll("[data-selection-handle]")).toHaveLength(3);
      } else if (nextPick === "both") {
        expect(picks.current.selectedIds).toEqual(new Set([input.annotationId, existing.id]));
        const bar = screen.getByRole("toolbar", { name: "Selection actions", hidden: true });
        expect(within(bar).getByLabelText("2 marks picked")).toBeTruthy();
        expect(within(bar).getByRole("button", { name: "Delete", hidden: true })).toBeTruthy();
      } else {
        expect(picks.current.selectedIds).toEqual(new Set(nextPick === "other" ? [existing.id] : []));
      }
      if (nextPick === "refused") {
        expect(mutateSavedAnnotationsAction).not.toHaveBeenCalled();
      } else {
        await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
        expect(mutateSavedAnnotationsAction).toHaveBeenCalledWith(expect.objectContaining({
          operations: [expect.objectContaining({
            type: "update", annotationId: input.annotationId, expectedRevision: 1,
            stroke: expect.objectContaining({
              points: expect.any(Array),
            }),
          })],
        }));
        expect(document.querySelector(`[data-annotation-id="${input.annotationId}"]`)?.getAttribute("d")).toContain("M 120 110");
      }
    },
  );

  it("keeps a line drawn with no signal picked, and duplicates and deletes it there", async () => {
    createAnnotationAction.mockRejectedValue(new TypeError("Failed to fetch"));
    const walkthroughId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    render(
      <ViewerActiveStateProvider value={{ walkthroughId, isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer walkthroughId={walkthroughId} floors={[{
            id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [],
          }]} pageCount={{ "floor-1": 1 }} activeTool="shape-line" annotationsByPage={{}} />
        </div>
      </ViewerActiveStateProvider>,
    );
    const picks = renderHook(() => useMarkupsSnapshot(walkthroughId)).result;
    const svg = document.querySelector("[data-stroke-layer-page]")!;
    fireEvent.pointerDown(svg, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(svg, { pointerId: 1, clientX: 700, clientY: 100 });
    fireEvent.pointerUp(svg, { pointerId: 1, clientX: 700, clientY: 100 });
    await waitFor(() => expect(listPendingMarks(walkthroughId)).toHaveLength(1));
    await act(async () => {});
    const drawn = listPendingMarks(walkthroughId)[0]!.tempId;
    expect([...picks.current.selectedIds]).toEqual([drawn]);

    const press = (name: string) => fireEvent.click(within(
      screen.getByRole("toolbar", { name: "Selection actions", hidden: true }),
    ).getByRole("button", { name, hidden: true }));
    press("Duplicate");
    await waitFor(() => expect(listPendingMarks(walkthroughId)).toHaveLength(2));
    await act(async () => {});
    const copy = listPendingMarks(walkthroughId).find(({ tempId }) => tempId !== drawn)!;
    expect([...picks.current.selectedIds]).toEqual([copy.tempId]);
    press("Delete");
    await waitFor(() => expect(listPendingMarks(walkthroughId).map(({ tempId }) => tempId)).toEqual([drawn]));
    window.localStorage.clear();
  });

  it("fails closed when the mounted viewer is not exact-active", async () => {
    render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walkthrough-2", isActive: true }}
      >
        <div data-page-key="floor-1:0" />
        <StrokeLayer
          walkthroughId="walkthrough-1"
          floors={[
            {
              id: "floor-1",
              name: "Floor 1",
              level_index: 0,
              active_asset_id: null,
              floor_assets: [],
            },
          ]}
          pageCount={{ "floor-1": 1 }}
          activeTool="shape-rect"
          annotationsByPage={{}}
        />
      </ViewerActiveStateProvider>,
    );
    const svg = await waitFor(() =>
      document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'),
    );
    fireEvent.pointerDown(svg!, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(svg!, { pointerId: 1, clientX: 300, clientY: 200 });
    expect(createAnnotationAction).not.toHaveBeenCalled();
  });

  it("creates typed text from the page and sends its box to storage", async () => {
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool="text"
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>,
    );
    const svg = await waitFor(() =>
      document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'),
    );
    fireEvent.pointerDown(svg!, { pointerId: 9, clientX: 180, clientY: 120 });
    fireEvent.pointerUp(svg!, { pointerId: 9, clientX: 180, clientY: 120 });
    const input = await screen.findByRole("textbox", { name: "Text annotation" });
    fireEvent.change(input, { target: { value: "Room 201" } });
    fireEvent.blur(input);

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const payload = createAnnotationAction.mock.calls[0]![0].stroke;
    // Survey's new text box: 16 pt words in a thin black box, drawn in around them.
    expect(payload.text).toEqual({
      kind: "text",
      value: "Room 201",
      fontSizePx: 21.333,
      format: { borderColor: "#000000", borderWidth: 1.333 },
    });
    const [left, , right] = payload.points as Array<{ xPct: number; yPct: number }>;
    expect((right!.xPct - left!.xPct) * 1000).toBeLessThan(160);
    expect((right!.yPct - left!.yPct) * 800).toBeLessThan(90);
    expect(payload.geometry.segments[0]).toHaveLength(5);
  });

  it("drops the picked stamp centred on each click and keeps the tool on", async () => {
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool="select"
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>,
    );
    const svg = await waitFor(() =>
      document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'),
    );
    let saved = 0;
    createAnnotationAction.mockImplementation(async (input: { stroke: unknown }) => ({
      ok: true,
      annotation: {
        id: `11111111-1111-4111-8111-00000000000${++saved}`,
        walkthroughId: "walkthrough-1",
        floorId: "floor-1",
        pageIndex: 0,
        kind: "pen",
        stroke: input.stroke,
        revision: 1,
        updatedAt: "2026-11-13T00:00:00.000Z",
      },
    }));
    act(() => setPickedStamp("EXISTING"));
    // A see-through copy follows the pointer at the size it will land (Survey).
    fireEvent.pointerMove(svg!, { pointerType: "mouse", clientX: 500, clientY: 250 });
    expect(document.querySelector<HTMLElement>("[data-held-mark]")?.style.left).toBe("420px");
    fireEvent.pointerDown(svg!, { pointerId: 9, button: 0, clientX: 500, clientY: 250 });
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector("[data-text-frame]")).not.toBeNull());
    fireEvent.pointerDown(svg!, { pointerId: 10, button: 0, clientX: 200, clientY: 100 });
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(document.querySelectorAll("[data-text-frame]")).toHaveLength(2));
    act(() => setPickedStamp(null));
    expect(document.querySelector("[data-held-mark]")).toBeNull();
    expect(screen.getAllByText("EXISTING")).toHaveLength(2);
    const payload = createAnnotationAction.mock.calls[0]![0].stroke;
    // Saved with its look written out, so the bar can change it as in Survey.
    expect(payload.text).toMatchObject({
      kind: "stamp",
      value: "EXISTING",
      format: { borderColor: STAMP_COLOR, textAlign: "center", verticalAlign: "middle" },
    });
    expect(payload.text.fontSizePx).toBeCloseTo(STAMP_FONT_PX, 5);
    expect(payload.text.format.borderWidth).toBeCloseTo(8 / 3, 5);
    expect(payload.color).toBe(STAMP_COLOR);
    const box = payload.geometry.segments[0] as Array<{ xPct: number; yPct: number }>;
    expect(box).toHaveLength(5);
    const xs = box.map((point) => point.xPct);
    const ys = box.map((point) => point.yPct);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(0.5, 5);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(0.5, 5);
  });

  it("highlights the sheet's own words dragged across, and draws the bands", async () => {
    // A 600 x 400 pt page with one line of 10 pt text, 6 pt a glyph.
    const line = "Room 201 Lobby";
    registerTextPage("floor-1:0", {
      getTextContent: async () => ({
        items: [{ str: line, width: line.length * 6, height: 10, transform: [10, 0, 0, 10, 100, 300], fontName: "f" }],
        styles: {},
      }),
      getViewport: ({ scale }: { scale: number }) => ({
        width: 600 * scale,
        height: 400 * scale,
        transform: [scale, 0, 0, -scale, 0, 400 * scale],
      }),
    });
    createAnnotationAction.mockImplementation(async (input: { stroke: unknown }) => ({
      ok: true,
      annotation: {
        id: "11111111-1111-4111-8111-000000000009",
        walkthroughId: "walkthrough-1",
        floorId: "floor-1",
        pageIndex: 0,
        kind: "highlighter",
        stroke: input.stroke,
        revision: 1,
        updatedAt: "2026-11-13T00:00:00.000Z",
      },
    }));
    try {
      render(
        <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
          <div data-testid="viewer-viewport">
            <div data-page-key="floor-1:0" />
            <StrokeLayer
              walkthroughId="walkthrough-1"
              floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
              pageCount={{ "floor-1": 1 }}
              activeTool="text-highlight"
              annotationsByPage={{}}
            />
          </div>
        </ViewerActiveStateProvider>,
      );
      const svg = await waitFor(() =>
        document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'),
      );
      // The sheet shows 1000 x 500 px: "Room" starts at 100/600 across, the
      // line sits at 96/400 down; "201" ends at 148/600.
      const at = (x: number, y: number) => ({ clientX: (x / 600) * 1000, clientY: (y / 400) * 500 });
      await new Promise((resolve) => setTimeout(resolve, 0));
      fireEvent.pointerDown(svg!, { pointerId: 4, button: 0, ...at(101, 96) });
      fireEvent.pointerMove(svg!, { pointerId: 4, ...at(147, 96) });
      fireEvent.pointerUp(svg!, { pointerId: 4, ...at(147, 96) });

      await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
      const payload = createAnnotationAction.mock.calls[0]![0];
      expect(payload.kind).toBe("highlighter");
      expect(payload.stroke.textMarkup.kind).toBe("highlight");
      expect(payload.stroke.textMarkup.text).toBe("Room 201");
      expect(payload.stroke.textMarkup.quads).toHaveLength(1);
      await waitFor(() => expect(document.querySelector("[data-text-highlight] path")).not.toBeNull());
    } finally {
      resetTextPages();
    }
  });

  it("does not persist a degenerate shape drag", async () => {
    render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walkthrough-1", isActive: true }}
      >
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[
              {
                id: "floor-1",
                name: "Floor 1",
                level_index: 0,
                active_asset_id: null,
                floor_assets: [],
              },
            ]}
            pageCount={{ "floor-1": 1 }}
            activeTool="shape-ellipse"
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>,
    );
    const svg = await waitFor(() =>
      document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'),
    );
    fireEvent.pointerDown(svg!, { pointerId: 7, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(svg!, { pointerId: 7, clientX: 800, clientY: 100 });
    expect(createAnnotationAction).not.toHaveBeenCalled();
  });

  it("draws a saved shape's hatch lines over it", async () => {
    const ring = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.1 },
      { xPct: 0.5, yPct: 0.5 },
      { xPct: 0.1, yPct: 0.5 },
      { xPct: 0.1, yPct: 0.1 },
    ];
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool="select"
            annotationsByPage={{
              "floor-1:0": [
                {
                  id: "11111111-1111-4111-8111-111111111111",
                  walkthrough_id: "walkthrough-1",
                  floor_id: "floor-1",
                  pageIndex: 0,
                  kind: "pen",
                  stroke: {
                    points: ring,
                    geometry: { type: "centerline", segments: [ring] },
                    color: "#123456",
                    opacity: 1,
                    widthPx: 2,
                    shape: { kind: "rect", hatch: "horizontal" },
                  },
                  updated_at: "2026-11-16T00:00:00.000Z",
                },
              ],
            }}
          />
        </div>
      </ViewerActiveStateProvider>,
    );
    const hatch = await waitFor(() => {
      const path = document.querySelector('[data-hatch="11111111-1111-4111-8111-111111111111"]');
      expect(path).not.toBeNull();
      return path!;
    });
    expect(hatch.getAttribute("stroke")).toBe("#123456");
    expect((hatch.getAttribute("d") ?? "").match(/M/g)?.length).toBeGreaterThan(3);
  });

  it("commits typed text on click-away (page, gray canvas, and tool switch) while Escape cancels (#486)", async () => {
    const renderLayer = (activeTool: "text" | "select") => (
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-testid="gray-canvas" />
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool={activeTool}
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>
    );

    const { rerender } = render(renderLayer("text"));
    const svg = await waitFor(() =>
      document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'),
    );

    // 1. Click away on the blank sheet commits typed text without Ctrl+Enter.
    fireEvent.pointerDown(svg!, { pointerId: 1, button: 0, clientX: 180, clientY: 120 });
    fireEvent.pointerUp(svg!, { pointerId: 1, button: 0, clientX: 180, clientY: 120 });
    const firstInput = await screen.findByRole("textbox", { name: "Text annotation" });
    fireEvent.change(firstInput, { target: { value: "Click away on page" } });
    fireEvent.pointerDown(svg!, { pointerId: 2, button: 0, clientX: 600, clientY: 320 });
    fireEvent.pointerUp(svg!, { pointerId: 2, button: 0, clientX: 600, clientY: 320 });
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    expect(createAnnotationAction.mock.calls[0]![0].stroke.text?.value).toBe("Click away on page");

    // 2. Click away outside the page (on gray viewport) commits typed text.
    fireEvent.pointerDown(svg!, { pointerId: 3, button: 0, clientX: 200, clientY: 160 });
    fireEvent.pointerUp(svg!, { pointerId: 3, button: 0, clientX: 200, clientY: 160 });
    const secondInput = await screen.findByRole("textbox", { name: "Text annotation" });
    fireEvent.change(secondInput, { target: { value: "Click away on viewport" } });
    fireEvent.pointerDown(screen.getByTestId("gray-canvas"), { pointerId: 4, button: 0, clientX: 10, clientY: 10 });
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(2));
    expect(createAnnotationAction.mock.calls[1]![0].stroke.text?.value).toBe("Click away on viewport");

    // 3. Switching active tool commits typed text.
    fireEvent.pointerDown(svg!, { pointerId: 5, button: 0, clientX: 220, clientY: 180 });
    fireEvent.pointerUp(svg!, { pointerId: 5, button: 0, clientX: 220, clientY: 180 });
    const thirdInput = await screen.findByRole("textbox", { name: "Text annotation" });
    fireEvent.change(thirdInput, { target: { value: "Committed on tool switch" } });
    rerender(renderLayer("select"));
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(3));
    expect(createAnnotationAction.mock.calls[2]![0].stroke.text?.value).toBe("Committed on tool switch");

    // 4. Escape closes the box and keeps the words, as Survey.
    rerender(renderLayer("text"));
    fireEvent.pointerDown(svg!, { pointerId: 6, button: 0, clientX: 240, clientY: 200 });
    fireEvent.pointerUp(svg!, { pointerId: 6, button: 0, clientX: 240, clientY: 200 });
    const fourthInput = await screen.findByRole("textbox", { name: "Text annotation" });
    fireEvent.change(fourthInput, { target: { value: "Kept on Escape" } });
    fireEvent.keyDown(fourthInput, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Text annotation" })).toBeNull();
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(4));
    expect(createAnnotationAction.mock.calls[3]![0].stroke.text?.value).toBe("Kept on Escape");

    // 5. Escape on an empty box leaves nothing behind.
    fireEvent.pointerDown(svg!, { pointerId: 7, button: 0, clientX: 700, clientY: 400 });
    fireEvent.pointerUp(svg!, { pointerId: 7, button: 0, clientX: 700, clientY: 400 });
    fireEvent.keyDown(await screen.findByRole("textbox", { name: "Text annotation" }), { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Text annotation" })).toBeNull();
    expect(createAnnotationAction).toHaveBeenCalledTimes(4);
  });

  it("keeps focus and blocks window tool hotkeys across 25+ typed characters (#491)", async () => {
    const windowKeyDown = vi.fn();
    window.addEventListener("keydown", windowKeyDown);
    try {
      render(
        <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
          <div data-testid="viewer-viewport">
            <div data-page-key="floor-1:0" />
            <StrokeLayer
              walkthroughId="walkthrough-1"
              floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
              pageCount={{ "floor-1": 1 }}
              activeTool="text"
              annotationsByPage={{}}
            />
          </div>
        </ViewerActiveStateProvider>,
      );
      const svg = await waitFor(() =>
        document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'),
      );
      fireEvent.pointerDown(svg!, { pointerId: 11, button: 0, clientX: 160, clientY: 140 });
      fireEvent.pointerUp(svg!, { pointerId: 11, button: 0, clientX: 160, clientY: 140 });
      const input = (await screen.findByRole("textbox", { name: "Text annotation" })) as HTMLTextAreaElement;
      // Rendered in an isolated HTML overlay, not inside <svg><foreignObject>.
      expect(input.closest("foreignObject")).toBeNull();
      expect(input.hasAttribute("data-text-draft")).toBe(true);
      expect(document.activeElement).toBe(input);

      const text = "Pass272 Camden Academy Test";
      let typed = "";
      for (const ch of text) {
        fireEvent.keyDown(input, { key: ch });
        typed += ch;
        fireEvent.change(input, { target: { value: typed } });
        fireEvent.keyUp(input, { key: ch });
        expect(document.activeElement).toBe(input);
      }
      expect(windowKeyDown).not.toHaveBeenCalled();

      fireEvent.pointerDown(svg!, { pointerId: 12, button: 0, clientX: 600, clientY: 340 });
      fireEvent.pointerUp(svg!, { pointerId: 12, button: 0, clientX: 600, clientY: 340 });
      await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
      expect(createAnnotationAction.mock.calls[0]![0].stroke.text?.value).toBe(text);
    } finally {
      window.removeEventListener("keydown", windowKeyDown);
    }
  });

  it("renders and saves a fast single-frame highlighter drag (#490)", async () => {
    createAnnotationAction.mockImplementationOnce(async (input: { kind: string; stroke: unknown }) => ({
      ok: true,
      annotation: {
        id: "11111111-1111-4111-8111-000000000490",
        walkthroughId: "walkthrough-1",
        floorId: "floor-1",
        pageIndex: 0,
        kind: input.kind,
        stroke: input.stroke,
        revision: 1,
        updatedAt: "2026-11-28T00:00:00.000Z",
      },
    }));
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool="highlighter"
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>,
    );
    const svg = await waitFor(() =>
      document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'),
    );
    // Fire pointerdown -> pointermove -> pointerup inside one synchronous act batch
    // (before any React re-render can propagate liveStroke state).
    act(() => {
      fireEvent.pointerDown(svg!, { pointerId: 15, button: 0, clientX: 100, clientY: 200 });
      fireEvent.pointerMove(svg!, { pointerId: 15, clientX: 400, clientY: 200 });
      fireEvent.pointerUp(svg!, { pointerId: 15, clientX: 400, clientY: 200 });
    });

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const input = createAnnotationAction.mock.calls[0]![0];
    expect(input.kind).toBe("highlighter");
    expect(input.stroke.points.length).toBeGreaterThanOrEqual(2);
    expect(input.stroke.opacity).toBeLessThan(1);
  });

  it("reports 16 pt on selected text and callout marks, updates fontSizePx without corrupting widthPx, and restores 16 pt on Undo (#499)", async () => {
    const mutateMock = vi.mocked(mutateSavedAnnotationsAction);
    let revision = 1;
    mutateMock.mockImplementation(async (rawInput) => {
      const input = rawInput as {
        mutationId: string;
        operations: Array<
          | { type: "update"; annotationId: string; expectedRevision: number; stroke: Record<string, unknown> }
          | { type: "delete"; annotationId: string; expectedRevision: number }
        >;
      };
      revision += 1;
      return {
        ok: true,
        mutationId: input.mutationId,
        annotations: input.operations.map((op) => ({
          id: op.annotationId,
          revision,
          updatedAt: "2026-11-28T00:00:01.000Z",
          deletedAt: null,
          stroke: op.type === "update" ? (op.stroke as never) : undefined,
        })),
      };
    });

    for (const kind of ["text", "callout"] as const) {
      cleanup();
      mutateMock.mockClear();
      createAnnotationAction.mockClear();
      revision = 1;

      const ring = [
        { xPct: 0.2, yPct: 0.2 },
        { xPct: 0.45, yPct: 0.2 },
        { xPct: 0.45, yPct: 0.34 },
        { xPct: 0.2, yPct: 0.34 },
        { xPct: 0.2, yPct: 0.2 },
      ];
      const segments =
        kind === "callout"
          ? [
              ring,
              [
                { xPct: 0.1, yPct: 0.1 },
                { xPct: 0.16, yPct: 0.27 },
                { xPct: 0.2, yPct: 0.27 },
              ],
            ]
          : [ring];
      const id =
        kind === "text"
          ? "11111111-1111-4111-8111-000000000499"
          : "11111111-1111-4111-8111-000000000498";

      const annotation = {
        id,
        walkthrough_id: "walkthrough-1",
        floor_id: "floor-1",
        pageIndex: 0,
        kind: "pen" as const,
        stroke: {
          points: ring,
          geometry: { type: "centerline" as const, segments },
          color: "#000000",
          opacity: 1,
          widthPx: 1,
          text: {
            kind,
            value: kind === "text" ? "Alpine" : "Panel A",
            fontSizePx: 21.333,
          },
        },
        revision: 1,
        created_at: "2026-11-28T00:00:00.000Z",
        updated_at: "2026-11-28T00:00:00.000Z",
      };

      render(
        <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
          <ViewerHistoryProvider walkthroughId="walkthrough-1">
            <ViewerToolbar activeTool="select" onToolChange={() => {}} />
            <div data-testid="viewer-viewport">
              <div data-page-key="floor-1:0" />
              <StrokeLayer
                walkthroughId="walkthrough-1"
                floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
                pageCount={{ "floor-1": 1 }}
                activeTool="select"
                annotationsByPage={{ "floor-1:0": [annotation] }}
              />
            </div>
          </ViewerHistoryProvider>
        </ViewerActiveStateProvider>,
      );

      await waitFor(() =>
        expect(document.querySelector(`[data-annotation-id="${id}"]`)).not.toBeNull(),
      );

      // Select the text/callout mark.
      act(() => {
        dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
          walkthroughId: "walkthrough-1",
          annotationIds: [id],
        });
      });

      // Toolbar Font size pill must show 16 pt, NOT 0.8 pt.
      // The words' settings are behind Aa, as Survey's, and stay open for the next pick.
      const words = await waitFor(() => {
        const found = document.querySelector<HTMLButtonElement>(".chrome-text-toggle--aa");
        expect(found).not.toBeNull();
        return found!;
      });
      if (words.getAttribute("aria-pressed") !== "true") fireEvent.click(words);
      const fontPill = await screen.findByRole("button", { name: "Font size: 16 pt" });
      expect(fontPill).not.toBeNull();
      expect(screen.queryByRole("button", { name: /0\.8 pt/ })).toBeNull();

      // Change size from 16 pt to 24 pt via the toolbar dropdown.
      fireEvent.click(fontPill);
      fireEvent.click(screen.getByRole("option", { name: "24 pt" }));

      await waitFor(() => expect(mutateMock).toHaveBeenCalledTimes(1));
      const updateInput = mutateMock.mock.calls[0]![0] as {
        operations: Array<{ type: string; stroke?: { widthPx: number; text?: { fontSizePx: number } } }>;
      };
      const updateOp = updateInput.operations[0]!;
      expect(updateOp.type).toBe("update");
      expect(updateOp.stroke?.text?.fontSizePx).toBe(32);
      expect(updateOp.stroke?.widthPx).toBe(1);

      // Rendered glyphs update to 32px and toolbar reads 24 pt.
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Font size: 24 pt" })).not.toBeNull(),
      );
      const renderedFontDiv = document.querySelector<HTMLElement>(
        `[data-annotation-id="${id}"] [data-mark-font]`,
      );
      expect(renderedFontDiv?.style.fontSize).toBe("32px");

      // Undo via the toolbar Undo button restores 16 pt (fontSizePx: 21.333) cleanly.
      const undoButton = screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement;
      await waitFor(() => expect(undoButton.disabled).toBe(false));
      fireEvent.click(undoButton);

      await waitFor(() => expect(mutateMock).toHaveBeenCalledTimes(2));
      const undoInput = mutateMock.mock.calls[1]![0] as {
        operations: Array<{ type: string; stroke?: { widthPx: number; text?: { fontSizePx: number } } }>;
      };
      const undoOp = undoInput.operations[0]!;
      expect(undoOp.type).toBe("update");
      expect(undoOp.stroke?.text?.fontSizePx).toBe(21.333);
      expect(undoOp.stroke?.widthPx).toBe(1);
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Font size: 16 pt" })).not.toBeNull(),
      );
      expect(
        document.querySelector<HTMLElement>(`[data-annotation-id="${id}"] [data-mark-font]`)
          ?.style.fontSize,
      ).toBe("21.333px");
    }
  });

  it("grows committed text box height to fit all 3 soft-wrapped lines without clipping (#507)", async () => {
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool="text"
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>,
    );
    const svg = await waitFor(() =>
      document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'),
    );
    // Click to open draft text box, type a 3-line phrase without hard newlines, then click away to commit.
    fireEvent.pointerDown(svg!, { pointerId: 21, button: 0, clientX: 200, clientY: 160 });
    fireEvent.pointerUp(svg!, { pointerId: 21, button: 0, clientX: 200, clientY: 160 });
    const input = (await screen.findByRole("textbox", { name: "Text annotation" })) as HTMLTextAreaElement;
    const phrase = "Pass342 made up phrase hello pencil eraser";
    fireEvent.change(input, { target: { value: phrase } });
    fireEvent.pointerDown(svg!, { pointerId: 22, button: 0, clientX: 700, clientY: 500 });
    fireEvent.pointerUp(svg!, { pointerId: 22, button: 0, clientX: 700, clientY: 500 });

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const committed = createAnnotationAction.mock.calls[0]![0].stroke;
    expect(committed.text?.value).toBe(phrase);

    // Page mock size in this suite is 1000 x 800; box width is 0.22 * 1000 = 220px.
    // At 21.333px font size (16pt) and a 1.31 line step, 3 wrapped lines need > 84px (> 0.105 heightPct).
    const ys = committed.points.map((p: { yPct: number }) => p.yPct);
    const heightPct = Math.max(...ys) - Math.min(...ys);
    expect(heightPct).toBeGreaterThan(0.105);
    expect(heightPct * 800).toBeGreaterThan(3 * 21.333 * 1.25 + 4);
  });

  it("renders pre-#507 short-height 3-line text and callout boxes unclipped on load and heals stored height on Ctrl+Enter without text changes (#511)", async () => {
    const phrase = "Pass342 made up phrase hello pencil eraser";
    const mutateMock = vi.mocked(mutateSavedAnnotationsAction);
    let revision = 1;
    mutateMock.mockImplementation(async (rawInput) => {
      const input = rawInput as {
        mutationId: string;
        operations: Array<
          | { type: "update"; annotationId: string; expectedRevision: number; stroke: Record<string, unknown> }
          | { type: "delete"; annotationId: string; expectedRevision: number }
        >;
      };
      revision += 1;
      return {
        ok: true,
        mutationId: input.mutationId,
        annotations: input.operations.map((op) => ({
          id: op.annotationId,
          revision,
          updatedAt: "2026-11-29T00:00:01.000Z",
          deletedAt: null,
          stroke: op.type === "update" ? (op.stroke as never) : undefined,
        })),
      };
    });

    for (const kind of ["text", "callout"] as const) {
      cleanup();
      mutateMock.mockClear();
      revision = 1;

      const shortRing = [
        { xPct: 0.14, yPct: 0.18 },
        { xPct: 0.36, yPct: 0.18 },
        { xPct: 0.36, yPct: 0.25 },
        { xPct: 0.14, yPct: 0.25 },
        { xPct: 0.14, yPct: 0.18 },
      ];
      const segments =
        kind === "callout"
          ? [
              shortRing,
              [
                { xPct: 0.08, yPct: 0.34 },
                { xPct: 0.126, yPct: 0.215 },
                { xPct: 0.14, yPct: 0.215 },
              ],
            ]
          : [shortRing];
      const id =
        kind === "text"
          ? "11111111-1111-4111-8111-000000000511"
          : "11111111-1111-4111-8111-000000000512";

      const annotation = {
        id,
        walkthrough_id: "walkthrough-1",
        floor_id: "floor-1",
        pageIndex: 0,
        kind: "pen" as const,
        stroke: {
          points: shortRing,
          geometry: { type: "centerline" as const, segments },
          color: "#dc2626",
          opacity: 1,
          widthPx: 1,
          text: {
            kind,
            value: phrase,
            fontSizePx: 21.333,
          },
        },
        revision: 1,
        created_at: "2026-11-28T00:00:00.000Z",
        updated_at: "2026-11-28T00:00:00.000Z",
      };

      render(
        <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
          <div data-testid="viewer-viewport">
            <div data-page-key="floor-1:0" />
            <StrokeLayer
              walkthroughId="walkthrough-1"
              floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
              pageCount={{ "floor-1": 1 }}
              activeTool="select"
              annotationsByPage={{ "floor-1:0": [annotation] }}
            />
          </div>
        </ViewerActiveStateProvider>,
      );

      // 1. On load (without editing), the rendered foreignObject uses the grown height (> 3 wrapped lines), not 0.07 * 800 = 56px.
      const fo = await waitFor(() => {
        const el = document.querySelector<SVGForeignObjectElement>(
          `[data-annotation-id="${id}"] foreignObject`,
        );
        expect(el).not.toBeNull();
        return el!;
      });
      const renderedHeight = Number(fo.getAttribute("height"));
      const minThreeLinesPx = 3 * 21.333 * (kind === "callout" ? 1.13 : 1.31) + (kind === "callout" ? 12 : 4);
      expect(renderedHeight).toBeGreaterThan(minThreeLinesPx);

      // 2. Double-clicking to edit and pressing Ctrl+Enter without changing text heals and persists the grown height.
      const hitTarget = document.querySelector<HTMLElement>(
        `[data-stroke-hit-segment="${id}:0"]`,
      );
      expect(hitTarget).not.toBeNull();
      fireEvent.doubleClick(hitTarget!);

      const editor = await screen.findByRole("textbox", { name: "Edit text" });
      expect((editor as HTMLTextAreaElement).value).toBe(phrase);
      fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
      fireEvent.blur(editor);

      await waitFor(() => expect(mutateMock).toHaveBeenCalledTimes(1));
      const updateOp = (
        mutateMock.mock.calls[0]![0] as {
          operations: Array<{
            type: string;
            stroke?: { points: Array<{ yPct: number }>; text?: { value: string } };
          }>;
        }
      ).operations[0]!;
      expect(updateOp.type).toBe("update");
      expect(updateOp.stroke?.text?.value).toBe(phrase);
      const savedYs = updateOp.stroke!.points.map((p) => p.yPct);
      // Page mock size in this suite is 1000 x 500.
      const savedHeightPx = (Math.max(...savedYs) - Math.min(...savedYs)) * 500;
      expect(savedHeightPx).toBeGreaterThan(minThreeLinesPx);
    }
  });

  it("does not emit a no-op update when re-committing an already-tall-enough text box with unchanged text (#511)", async () => {
    const mutateMock = vi.mocked(mutateSavedAnnotationsAction);
    mutateMock.mockClear();
    const tallRing = [
      { xPct: 0.14, yPct: 0.18 },
      { xPct: 0.36, yPct: 0.18 },
      { xPct: 0.36, yPct: 0.42 },
      { xPct: 0.14, yPct: 0.42 },
      { xPct: 0.14, yPct: 0.18 },
    ];
    const id = "11111111-1111-4111-8111-000000000513";
    const annotation = {
      id,
      walkthrough_id: "walkthrough-1",
      floor_id: "floor-1",
      pageIndex: 0,
      kind: "pen" as const,
      stroke: {
        points: tallRing,
        geometry: { type: "centerline" as const, segments: [tallRing] },
        color: "#000000",
        opacity: 1,
        widthPx: 1,
        text: {
          kind: "text" as const,
          value: "Short label",
          fontSizePx: 21.333,
        },
      },
      revision: 1,
      created_at: "2026-11-28T00:00:00.000Z",
      updated_at: "2026-11-28T00:00:00.000Z",
    };

    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool="select"
            annotationsByPage={{ "floor-1:0": [annotation] }}
          />
        </div>
      </ViewerActiveStateProvider>,
    );

    const hitTarget = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${id}:0"]`);
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.doubleClick(hitTarget);
    const editor = await screen.findByRole("textbox", { name: "Edit text" });
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    fireEvent.blur(editor);

    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Edit text" })).toBeNull());
    expect(mutateMock).not.toHaveBeenCalled();
  });
});
