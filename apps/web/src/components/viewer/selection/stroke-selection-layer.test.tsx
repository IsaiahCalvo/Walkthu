// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { StrokeSelectionLayer } from "./stroke-selection-layer";

const PAGE_W = 1000;
const PAGE_H = 500;

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  callback: () => void;
  constructor(callback: () => void) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }
  observe() {}
  disconnect() {}
}

function makeStroke(
  id: string,
  points: Array<{ xPct: number; yPct: number }> = [
    { xPct: 0.1, yPct: 0.2 },
    { xPct: 0.3, yPct: 0.4 },
  ],
): AnnotationRecord {
  return {
    id,
    walkthrough_id: "w1",
    floor_id: "f1",
    pageIndex: 0,
    kind: "pen",
    stroke: { points, color: "#000000", opacity: 1, widthPx: 2 },
    updated_at: "2026-07-01T00:00:00.000Z",
  };
}

function stubRect(el: Element, rect: Partial<DOMRect>) {
  Object.defineProperty(el, "getBoundingClientRect", {
    configurable: true,
    value: () => ({
      left: 0,
      top: 0,
      right: rect.width ?? 0,
      bottom: rect.height ?? 0,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      toJSON: () => ({}),
      ...rect,
    }),
  });
}

function pointerEvent(
  type: string,
  init: {
    pointerId?: number;
    clientX?: number;
    clientY?: number;
    button?: number;
    shiftKey?: boolean;
    altKey?: boolean;
  },
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, {
    pointerId: 1,
    button: 0,
    clientX: 0,
    clientY: 0,
    shiftKey: false,
    altKey: false,
    ...init,
  });
  return event;
}

function setup({
  annotations = [makeStroke("s1")],
  selectedIds = new Set<string>(["s1"]),
  readonly = false,
}: {
  annotations?: AnnotationRecord[];
  selectedIds?: Set<string>;
  readonly?: boolean;
} = {}) {
  const onReplaceSelection = vi.fn();
  const onCommitTransform = vi.fn();
  const onTransformingIdsChange = vi.fn();

  const utils = render(
    <StrokeSelectionLayer
      pageKey="f1:0"
      isSelectTool
      readonly={readonly}
      annotations={annotations}
      selectedAnnotationIds={selectedIds}
      onReplaceSelection={onReplaceSelection}
      onCommitTransform={onCommitTransform}
      onTransformingIdsChange={onTransformingIdsChange}
    />,
  );

  const svg = utils.container.querySelector(
    '[data-stroke-selection-layer="f1:0"]',
  ) as SVGSVGElement;
  expect(svg).toBeTruthy();
  stubRect(svg.parentElement!, { width: PAGE_W, height: PAGE_H });
  stubRect(svg, { width: PAGE_W, height: PAGE_H });
  Object.defineProperty(svg, "clientWidth", {
    configurable: true,
    value: PAGE_W,
  });
  Object.defineProperty(svg, "clientHeight", {
    configurable: true,
    value: PAGE_H,
  });
  // jsdom has no layout: replay the ResizeObserver measure now that the
  // rects are stubbed.
  act(() => {
    for (const instance of FakeResizeObserver.instances) instance.callback();
  });

  return {
    ...utils,
    svg,
    onReplaceSelection,
    onCommitTransform,
    onTransformingIdsChange,
  };
}

describe("StrokeSelectionLayer", () => {
  beforeEach(() => {
    FakeResizeObserver.instances = [];
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    // The zoom-sampling rAF loop is irrelevant under jsdom; keep it inert so
    // it can't recurse.
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => {});
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("renders a hit path per stroke and the selection overlay with handles", () => {
    const { container } = setup();
    expect(
      container.querySelector('[data-stroke-hit-path="s1"]'),
    ).toBeTruthy();
    expect(
      container.querySelector("[data-stroke-selection-overlay]"),
    ).toBeTruthy();
    const handles = container.querySelectorAll("[data-resize-handle]");
    expect(handles.length).toBeGreaterThanOrEqual(4);
    expect(
      container.querySelector('[data-rotation-handle="mtr"]'),
    ).toBeTruthy();
  });

  it("selects an unselected stroke on pointerdown", () => {
    const { container, onReplaceSelection } = setup({
      selectedIds: new Set(),
    });
    const hitPath = container.querySelector('[data-stroke-hit-path="s1"]')!;
    act(() => {
      hitPath.dispatchEvent(pointerEvent("pointerdown", {}));
    });
    expect(onReplaceSelection).toHaveBeenCalledWith(["s1"]);
  });

  it("shift-click adds to the selection; alt-click removes", () => {
    const { container, onReplaceSelection } = setup({
      annotations: [
        makeStroke("s1"),
        makeStroke("s2", [
          { xPct: 0.6, yPct: 0.6 },
          { xPct: 0.8, yPct: 0.8 },
        ]),
      ],
      selectedIds: new Set(["s1"]),
    });
    act(() => {
      container
        .querySelector('[data-stroke-hit-path="s2"]')!
        .dispatchEvent(pointerEvent("pointerdown", { shiftKey: true }));
    });
    expect(onReplaceSelection).toHaveBeenCalledWith(["s1", "s2"]);

    act(() => {
      container
        .querySelector('[data-stroke-hit-path="s1"]')!
        .dispatchEvent(pointerEvent("pointerdown", { altKey: true }));
    });
    expect(onReplaceSelection).toHaveBeenLastCalledWith([]);
  });

  it("drag-moves the selection and commits translated geometry", () => {
    const { container, onCommitTransform, onTransformingIdsChange } = setup();
    const hitPath = container.querySelector('[data-stroke-hit-path="s1"]')!;

    act(() => {
      hitPath.dispatchEvent(
        pointerEvent("pointerdown", { clientX: 100, clientY: 100 }),
      );
    });
    act(() => {
      window.dispatchEvent(
        pointerEvent("pointermove", { clientX: 150, clientY: 130 }),
      );
    });
    // The base layer is told to hide the stroke while the preview drags.
    expect(onTransformingIdsChange).toHaveBeenCalledWith(
      "f1:0",
      new Set(["s1"]),
    );
    expect(
      container.querySelector("[data-stroke-transform-preview]"),
    ).toBeTruthy();

    act(() => {
      window.dispatchEvent(
        pointerEvent("pointerup", { clientX: 150, clientY: 130 }),
      );
    });

    expect(onCommitTransform).toHaveBeenCalledTimes(1);
    const updates = onCommitTransform.mock.calls[0]![0] as Array<{
      annotationId: string;
      stroke: { points: Array<{ xPct: number; yPct: number }> };
    }>;
    expect(updates).toHaveLength(1);
    expect(updates[0]!.annotationId).toBe("s1");
    // +50px on a 1000px page = +0.05; +30px on a 500px page = +0.06.
    expect(updates[0]!.stroke.points).toEqual([
      { xPct: 0.15, yPct: 0.26 },
      { xPct: 0.35, yPct: 0.46 },
    ]);
    // Preview cleanup restores the base-layer copy.
    expect(onTransformingIdsChange).toHaveBeenLastCalledWith("f1:0", null);
  });

  it("Escape cancels an in-progress transform without committing", () => {
    const { container, onCommitTransform } = setup();
    const hitPath = container.querySelector('[data-stroke-hit-path="s1"]')!;

    act(() => {
      hitPath.dispatchEvent(
        pointerEvent("pointerdown", { clientX: 100, clientY: 100 }),
      );
    });
    act(() => {
      window.dispatchEvent(
        pointerEvent("pointermove", { clientX: 200, clientY: 200 }),
      );
    });
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    act(() => {
      window.dispatchEvent(
        pointerEvent("pointerup", { clientX: 200, clientY: 200 }),
      );
    });
    expect(onCommitTransform).not.toHaveBeenCalled();
    expect(
      container.querySelector("[data-stroke-transform-preview]"),
    ).toBeNull();
  });

  it("resize drag scales geometry around the opposite anchor", () => {
    const { container, onCommitTransform } = setup();
    // Selection bbox: points (100,100)-(300,200) padded by widthPx/2=1 →
    // left 99, top 99, w 202, h 102.
    const brHandle = container.querySelector('[data-resize-handle="br"]')!;
    act(() => {
      brHandle.dispatchEvent(
        pointerEvent("pointerdown", { clientX: 301, clientY: 201 }),
      );
    });
    act(() => {
      window.dispatchEvent(
        pointerEvent("pointermove", { clientX: 503, clientY: 303 }),
      );
    });
    act(() => {
      window.dispatchEvent(
        pointerEvent("pointerup", { clientX: 503, clientY: 303 }),
      );
    });
    expect(onCommitTransform).toHaveBeenCalledTimes(1);
    const updates = onCommitTransform.mock.calls[0]![0] as Array<{
      stroke: { points: Array<{ xPct: number; yPct: number }> };
    }>;
    // scaleX = (202+202)/202 = 2, scaleY = (102+102)/102 = 2, anchor (99,99).
    // p1 (100,100) → (101,101) → (0.101, 0.202)
    // p2 (300,200) → (501,301) → (0.501, 0.602)
    expect(updates[0]!.stroke.points[0]!.xPct).toBeCloseTo(0.101, 4);
    expect(updates[0]!.stroke.points[0]!.yPct).toBeCloseTo(0.202, 4);
    expect(updates[0]!.stroke.points[1]!.xPct).toBeCloseTo(0.501, 4);
    expect(updates[0]!.stroke.points[1]!.yPct).toBeCloseTo(0.602, 4);
  });

  it("readonly hides handles and never starts a transform", () => {
    const { container, onCommitTransform, onReplaceSelection } = setup({
      readonly: true,
    });
    expect(container.querySelector("[data-resize-handle]")).toBeNull();
    expect(container.querySelector("[data-rotation-handle]")).toBeNull();
    // The dashed frame still marks the selection.
    expect(
      container.querySelector("[data-stroke-selection-overlay]"),
    ).toBeTruthy();

    const hitPath = container.querySelector('[data-stroke-hit-path="s1"]')!;
    act(() => {
      hitPath.dispatchEvent(
        pointerEvent("pointerdown", { clientX: 100, clientY: 100 }),
      );
    });
    act(() => {
      window.dispatchEvent(
        pointerEvent("pointermove", { clientX: 200, clientY: 200 }),
      );
      window.dispatchEvent(
        pointerEvent("pointerup", { clientX: 200, clientY: 200 }),
      );
    });
    expect(onCommitTransform).not.toHaveBeenCalled();
    // Selection clicks still work for share-mode viewers.
    expect(onReplaceSelection).not.toHaveBeenCalled(); // already selected
  });

  it("yields the press to a pin covered by the hit path and replays it there", () => {
    const { container, onReplaceSelection, onTransformingIdsChange } = setup({
      selectedIds: new Set(),
    });

    // A pin marker sits under the pointer (pin overlay z-50, below the
    // selection layer's z-60 hit paths).
    const pin = document.createElement("div");
    pin.setAttribute("data-pin-id", "p1");
    const pinGlyph = document.createElement("span");
    pin.appendChild(pinGlyph);
    document.body.appendChild(pin);
    const receivedOnPin: Array<{ type: string; clientX: number }> = [];
    pin.addEventListener("pointerdown", (e) => {
      receivedOnPin.push({
        type: e.type,
        clientX: (e as MouseEvent).clientX,
      });
    });
    const elementsFromPoint = vi.fn(() => [pinGlyph as Element]);
    Object.defineProperty(document, "elementsFromPoint", {
      configurable: true,
      value: elementsFromPoint,
    });

    try {
      const hitPath = container.querySelector('[data-stroke-hit-path="s1"]')!;
      act(() => {
        hitPath.dispatchEvent(
          pointerEvent("pointerdown", { clientX: 120, clientY: 110 }),
        );
      });

      // The stroke neither selects nor starts a move drag…
      expect(onReplaceSelection).not.toHaveBeenCalled();
      act(() => {
        window.dispatchEvent(
          pointerEvent("pointermove", { clientX: 180, clientY: 160 }),
        );
      });
      expect(onTransformingIdsChange).not.toHaveBeenCalledWith(
        "f1:0",
        expect.any(Set),
      );
      // …and the press was replayed on the pin with the pointer position.
      expect(elementsFromPoint).toHaveBeenCalledWith(120, 110);
      expect(receivedOnPin).toEqual([{ type: "pointerdown", clientX: 120 }]);
    } finally {
      delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
      pin.remove();
    }
  });

  it("still selects the stroke when no pin is under the pointer", () => {
    const elementsFromPoint = vi.fn(() => [] as Element[]);
    Object.defineProperty(document, "elementsFromPoint", {
      configurable: true,
      value: elementsFromPoint,
    });
    try {
      const { container, onReplaceSelection } = setup({
        selectedIds: new Set(),
      });
      act(() => {
        container
          .querySelector('[data-stroke-hit-path="s1"]')!
          .dispatchEvent(pointerEvent("pointerdown", {}));
      });
      expect(onReplaceSelection).toHaveBeenCalledWith(["s1"]);
    } finally {
      delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
    }
  });

  it("renders nothing when the select tool is inactive", () => {
    const { container } = render(
      <StrokeSelectionLayer
        pageKey="f1:0"
        isSelectTool={false}
        readonly={false}
        annotations={[makeStroke("s1")]}
        selectedAnnotationIds={new Set(["s1"])}
        onReplaceSelection={vi.fn()}
        onCommitTransform={vi.fn()}
        onTransformingIdsChange={vi.fn()}
      />,
    );
    expect(
      container.querySelector("[data-stroke-selection-layer]"),
    ).toBeNull();
  });
});
