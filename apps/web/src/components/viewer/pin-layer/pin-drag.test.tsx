// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePinDrag } from "./pin-drag";

const handlers = { onDragStart: vi.fn(), onDragMove: vi.fn(), onDragCancel: vi.fn(), onDragEnd: vi.fn() };

function Node() {
  const ref = useRef<HTMLDivElement | null>(null);
  usePinDrag(ref, "node-1", true, handlers);
  return <div ref={ref} data-testid="node" />;
}

function hold() {
  render(<Node />);
  const node = screen.getByTestId("node");
  fireEvent.pointerDown(node, { pointerId: 1, button: 0, isPrimary: true, clientX: 10, clientY: 10 });
  return node;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("usePinDrag and Escape (KAL-987)", () => {
  it("puts the Node back, saves nothing, and leaves Escape to no one else", () => {
    const later = vi.fn();
    window.addEventListener("keydown", later);
    hold();
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 60, clientY: 40 });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(handlers.onDragCancel).toHaveBeenCalledTimes(1);
    expect(later).not.toHaveBeenCalled();

    // The mouse is still down: it moves nothing more, and letting go saves nothing.
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 90, clientY: 90 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 90, clientY: 90 });
    expect(handlers.onDragMove).toHaveBeenCalledTimes(1);
    expect(handlers.onDragEnd).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(later).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", later);
  });

  it("leaves Escape alone before the press has moved", () => {
    const later = vi.fn();
    window.addEventListener("keydown", later);
    hold();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(later).toHaveBeenCalledTimes(1);
    expect(handlers.onDragCancel).not.toHaveBeenCalled();
    window.removeEventListener("keydown", later);
  });

  it("still saves a plain drag", () => {
    hold();
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 60, clientY: 40 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 60, clientY: 40 });
    expect(handlers.onDragEnd).toHaveBeenCalledWith("node-1", 50, 30);
  });
});
