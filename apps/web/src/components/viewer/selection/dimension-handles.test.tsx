// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { DimensionHandles, dragDimension } from "./dimension-handles";

const start = {
  dim: { size: 8 },
  leader: 14,
  offset: { x: 0, y: 0 },
  turn: 0,
  line: { start: { x: 100, y: 100 }, end: { x: 300, y: 100 } },
  caption: { x: 200, y: 86 },
};

describe("dragDimension", () => {
  it("moves the dimension line off from what it measures, and only that way", () => {
    expect(dragDimension("leader", start, { x: 150, y: 86 }, { x: 190, y: 66 })).toEqual({ size: 8, leader: 34 });
    expect(dragDimension("leader", start, { x: 150, y: 86 }, { x: 150, y: 116 })).toMatchObject({ leader: -16 });
  });

  it("carries the words anywhere, and puts them back on the line within a point", () => {
    expect(dragDimension("caption", start, { x: 200, y: 86 }, { x: 240.126, y: 120 })).toMatchObject({
      captionOffset: { x: 40.13, y: 34 },
    });
    const moved = { ...start, dim: { captionOffset: { x: 5, y: 0 } }, offset: { x: 5, y: 0 } };
    expect(dragDimension("caption", moved, { x: 205, y: 86 }, { x: 200.5, y: 86 })).toEqual({});
  });

  it("turns the words: free, in 15 degree steps with Shift, and level near level", () => {
    const top = { x: 200, y: 66 };
    const at = (deg: number) => ({
      x: 200 + 20 * Math.sin((deg * Math.PI) / 180),
      y: 86 - 20 * Math.cos((deg * Math.PI) / 180),
    });
    expect(dragDimension("caption-turn", start, top, at(40)).captionTurn).toBeCloseTo(40, 0);
    expect(dragDimension("caption-turn", start, top, at(40), true).captionTurn).toBe(45);
    expect(dragDimension("caption-turn", start, top, at(2)).captionTurn).toBeUndefined();
  });
});

describe("DimensionHandles", () => {
  afterEach(cleanup);
  const run = [{ xPct: 0.2, yPct: 0.5 }, { xPct: 0.6, yPct: 0.5 }];
  const stroke = {
    points: run,
    geometry: { type: "centerline", segments: [run] },
    shape: { kind: "line" },
    measure: { kind: "length", dim: { leader: 14 } },
    color: "#ff0000",
    opacity: 1,
    widthPx: 2,
  } as unknown as AnnotationStroke;
  const show = (value = stroke) => {
    const onPreview = vi.fn();
    const onCommit = vi.fn();
    render(
      <DimensionHandles
        stroke={value}
        size={{ width: 500, height: 400 }}
        pageWidth={500}
        line={{ start: { x: 100, y: 200 }, end: { x: 300, y: 200 } }}
        scale={1}
        toPage={(x, y) => ({ x, y })}
        onPreview={onPreview}
        onCommit={onCommit}
      />,
    );
    return { onPreview, onCommit, pill: screen.getByRole("button", { name: "Move the dimension line" }) };
  };

  it("draws while dragging and saves once on release", () => {
    const { onPreview, onCommit, pill } = show();
    fireEvent.pointerDown(pill, { button: 0, pointerId: 1, clientX: 150, clientY: 186 });
    fireEvent.pointerMove(pill, { pointerId: 1, clientX: 150, clientY: 176 });
    fireEvent.pointerMove(pill, { pointerId: 1, clientX: 150, clientY: 166 });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.pointerUp(pill, { pointerId: 1 });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0]![0].measure).toEqual({ kind: "length", dim: { leader: 34 } });
    expect(onPreview).toHaveBeenLastCalledWith(null);
  });

  it("puts the mark back on Escape, and a plain press saves nothing", () => {
    const { onPreview, onCommit, pill } = show();
    fireEvent.pointerDown(pill, { button: 0, pointerId: 1, clientX: 150, clientY: 186 });
    fireEvent.pointerMove(pill, { pointerId: 1, clientX: 150, clientY: 166 });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onPreview).toHaveBeenLastCalledWith(null);
    fireEvent.pointerUp(pill, { pointerId: 1 });
    fireEvent.pointerDown(pill, { button: 0, pointerId: 2, clientX: 150, clientY: 186 });
    fireEvent.pointerUp(pill, { pointerId: 2 });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("shows on no other mark", () => {
    const { container } = render(
      <DimensionHandles
        stroke={{ ...stroke, measure: { kind: "perimeter" } } as AnnotationStroke}
        size={{ width: 500, height: 400 }}
        pageWidth={500}
        line={{ start: { x: 0, y: 0 }, end: { x: 1, y: 1 } }}
        scale={1}
        toPage={() => null}
        onPreview={vi.fn()}
        onCommit={vi.fn()}
      />,
    );
    expect(container.childElementCount).toBe(0);
  });
});
