// @vitest-environment jsdom

import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { PageStrokeOverlay, type PageStrokeOverlayProps } from "./stroke-layer";

const point = (xPct: number, yPct: number) => ({ xPct, yPct });
const ink: AnnotationStroke = { points: [point(.1, .5), point(.9, .5)], color: "#000000", opacity: 1, widthPx: 8 };
const annotation = (id: string, stroke = ink): AnnotationRecord => ({ id, walkthrough_id: "walkthrough-1", floor_id: "floor-1", pageIndex: 0, kind: "pen", stroke, revision: 1, updated_at: "2026-10-15T00:00:00.000Z" });
const rectPoints = [point(.25, .2), point(.75, .2), point(.75, .8), point(.25, .8), point(.25, .2)];

function props(overrides: Partial<PageStrokeOverlayProps> = {}): PageStrokeOverlayProps {
  return {
    floorId: "floor-1", pageIndex: 0, pageKey: "floor-1:0", activeTool: "eraser", canMutate: true,
    eraserMode: "partial", eraserRadiusPx: 4, penStyle: { color: "#000000", widthPx: 2 },
    highlighterStyle: { color: "#ffff00", widthPx: 12 }, textStyle: { color: "#000000", widthPx: 16, opacity: 1 },
    annotations: [annotation("ink")], selectedAnnotationIds: new Set(), liveStroke: null,
    onStrokeStart: vi.fn(), onStrokePoint: vi.fn(), onStrokeEnd: vi.fn(), onStrokeCancel: vi.fn(),
    onTextCreate: vi.fn(), onEraseAnnotation: vi.fn(), onUpdateAnnotation: vi.fn(), onPartialErase: vi.fn(),
    onPartialEraseRejected: vi.fn(), onSelectAnnotation: vi.fn(), onClearSelection: vi.fn(), onPageRendered: vi.fn(),
    ...overrides,
  };
}

async function mount(settings: PageStrokeOverlayProps) {
  const view = render(<div data-page-key="floor-1:0"><PageStrokeOverlay {...settings} /></div>);
  const svg = view.container.querySelector<SVGSVGElement>("svg")!;
  await waitFor(() => expect(svg.style.pointerEvents).toBe(settings.canMutate && settings.activeTool === "eraser" ? "auto" : "none"));
  return { ...view, svg, rerenderSettings: (next: PageStrokeOverlayProps) => view.rerender(<div data-page-key="floor-1:0"><PageStrokeOverlay {...next} /></div>) };
}

function pointer(svg: SVGSVGElement, kind: "Down" | "Move" | "Up" | "Cancel", x: number, y: number, pointerId = 1, extras = {}) {
  fireEvent[`pointer${kind}`](svg, { pointerId, clientX: x, clientY: y, button: 0, buttons: kind === "Up" ? 0 : 1, isPrimary: true, ...extras });
}

describe("PDF eraser swept gestures", () => {
  beforeEach(() => {
    class TestPointerEvent extends MouseEvent {
      pointerId: number; isPrimary: boolean;
      constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; this.isPrimary = init.isPrimary ?? true; }
    }
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("IntersectionObserver", class {
      constructor(private callback: IntersectionObserverCallback) {}
      observe(target: Element) { this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
      disconnect() {}
    });
    vi.stubGlobal("CSS", { escape: (value: string) => value });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 500, width: 1000, height: 500, toJSON: () => ({}) });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("whole mode captures blank page and deletes every touched stroke in one batch", async () => {
    const settings = props({ eraserMode: "entire", annotations: [annotation("one"), annotation("two", { ...ink, points: [point(.1, .7), point(.9, .7)] })] });
    const { svg } = await mount(settings);
    expect(svg.style.zIndex).toBe("49");
    pointer(svg, "Down", 500, 50);
    pointer(svg, "Move", 500, 400);
    pointer(svg, "Up", 500, 450);
    expect(settings.onPartialErase).toHaveBeenCalledTimes(1);
    expect(settings.onPartialErase).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ annotation: expect.objectContaining({ id: "one" }), stroke: null }), expect.objectContaining({ annotation: expect.objectContaining({ id: "two" }), stroke: null })]));
    expect(settings.onClearSelection).toHaveBeenCalledTimes(1);
  });

  it("includes the release tail even without a final pointermove", async () => {
    const settings = props(); const { svg } = await mount(settings);
    pointer(svg, "Down", 500, 10); pointer(svg, "Move", 500, 100); pointer(svg, "Up", 500, 400);
    expect(settings.onPartialErase).toHaveBeenCalledTimes(1);
    const change = vi.mocked(settings.onPartialErase).mock.calls[0]![0][0]!;
    expect(change.stroke?.geometry?.type).toBe("outline");
  });

  it("does not let a secondary pointer replace, move or release the active eraser", async () => {
    const settings = props({ eraserMode: "entire" }); const { svg } = await mount(settings);
    pointer(svg, "Down", 500, 30, 1); pointer(svg, "Down", 500, 250, 2, { isPrimary: false });
    pointer(svg, "Move", 500, 400, 2); pointer(svg, "Up", 500, 400, 2);
    expect(settings.onPartialErase).not.toHaveBeenCalled();
    pointer(svg, "Up", 500, 400, 1);
    expect(settings.onPartialErase).toHaveBeenCalledTimes(1);
  });

  it("freezes mode and size until the next gesture", async () => {
    const settings = props(); const view = await mount(settings);
    pointer(view.svg, "Down", 500, 50);
    view.rerenderSettings({ ...settings, eraserMode: "entire", eraserRadiusPx: 64 });
    pointer(view.svg, "Up", 500, 450);
    expect(vi.mocked(settings.onPartialErase).mock.calls[0]![0][0]!.stroke?.geometry?.type).toBe("outline");
    pointer(view.svg, "Down", 500, 50); pointer(view.svg, "Up", 500, 450);
    expect(vi.mocked(settings.onPartialErase).mock.calls[1]![0][0]!.stroke).toBeNull();
  });

  it("partial mode deletes shapes and painted callouts atomically while leaving hollow interiors alone", async () => {
    const shape = annotation("shape", { ...ink, points: rectPoints, geometry: { type: "centerline", segments: [rectPoints] }, shape: { kind: "rect" } });
    const callout = annotation("callout", { ...ink, points: rectPoints, geometry: { type: "centerline", segments: [rectPoints] }, text: { kind: "callout", value: "Room", fontSizePx: 16 } });
    const settings = props({ annotations: [shape, callout] }); const { svg } = await mount(settings);
    pointer(svg, "Down", 400, 250); pointer(svg, "Up", 600, 250);
    expect(vi.mocked(settings.onPartialErase).mock.calls[0]![0].map(change => change.annotation.id)).toEqual(["callout"]);
    pointer(svg, "Down", 0, 250); pointer(svg, "Up", 1000, 250);
    expect(vi.mocked(settings.onPartialErase).mock.calls[1]![0].find(change => change.annotation.id === "shape")?.stroke).toBeNull();
  });

  it("keeps long paused drags and crowded pages, then commits interruptions once", async () => {
    const annotations = Array.from({ length: 12 }, (_, index) => annotation(`mark-${index}`, { ...ink, points: [point(.1, .2 + index * .05), point(.9, .2 + index * .05)] }));
    const settings = props({ annotations, eraserMode: "entire" }); const view = await mount(settings);
    pointer(view.svg, "Down", 500, 40);
    for (let index = 0; index < 550; index++) pointer(view.svg, "Move", 500, 40);
    pointer(view.svg, "Move", 500, 450); pointer(view.svg, "Cancel", 500, 450);
    expect(settings.onPartialErase).toHaveBeenCalledTimes(1);
    expect(vi.mocked(settings.onPartialErase).mock.calls[0]![0]).toHaveLength(12);
    expect(settings.onPartialEraseRejected).not.toHaveBeenCalled();
    pointer(view.svg, "Up", 500, 450);
    expect(settings.onPartialErase).toHaveBeenCalledTimes(1);
  });

  it("commits a normal tool switch, but cancels when mutation permission disappears", async () => {
    const settings = props({ eraserMode: "entire" }); const view = await mount(settings);
    pointer(view.svg, "Down", 500, 250);
    view.rerenderSettings({ ...settings, activeTool: "select" });
    expect(settings.onPartialErase).toHaveBeenCalledTimes(1);
    view.rerenderSettings(settings);
    pointer(view.svg, "Down", 500, 250);
    view.rerenderSettings({ ...settings, canMutate: false });
    expect(settings.onPartialErase).toHaveBeenCalledTimes(1);
    expect(view.container.querySelector('[data-annotation-id="ink"]')).not.toBeNull();
  });
});
