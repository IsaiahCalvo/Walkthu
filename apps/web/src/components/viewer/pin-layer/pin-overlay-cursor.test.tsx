// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PinOverlay } from "./pin-overlay";
import { INITIAL_PIN_STATE } from "./pin-state";

vi.mock("@/app/actions", () => ({
  createNodeAction: vi.fn(async () => ({ ok: false })),
  updateNodeAction: vi.fn(async () => ({ ok: true })),
}));

afterEach(() => {
  cleanup();
});

function sizeOverlay(overlay: HTMLElement) {
  Object.defineProperty(overlay, "offsetWidth", {
    configurable: true,
    value: 200,
  });
  Object.defineProperty(overlay, "offsetHeight", {
    configurable: true,
    value: 200,
  });
  vi.spyOn(overlay, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    right: 200,
    bottom: 200,
    width: 200,
    height: 200,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
}

describe("PinOverlay cursor", () => {
  it("uses crosshair only while a select-mode marquee drag is active", () => {
    render(
      <PinOverlay
        walkthroughId="walkthrough-1"
        floorId="floor-1"
        pageIndex={0}
        nodes={[]}
        state={{ ...INITIAL_PIN_STATE, activeTool: "select" }}
        dispatch={vi.fn()}
        onPinMount={vi.fn()}
      />,
    );

    const overlay = screen.getByTestId("pin-overlay");
    sizeOverlay(overlay);

    expect(overlay.getAttribute("style")).toContain("cursor: default");

    fireEvent.pointerDown(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 10,
      clientY: 10,
    });
    expect(overlay.getAttribute("style")).toContain("cursor: default");

    fireEvent.pointerMove(overlay, {
      pointerId: 1,
      clientX: 40,
      clientY: 30,
    });
    expect(overlay.getAttribute("style")).toContain("cursor: crosshair");

    fireEvent.pointerUp(overlay, {
      button: 0,
      pointerId: 1,
      clientX: 40,
      clientY: 30,
    });
    expect(overlay.getAttribute("style")).toContain("cursor: default");
  });
});
