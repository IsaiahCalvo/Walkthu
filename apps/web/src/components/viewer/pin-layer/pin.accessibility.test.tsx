// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Pin, type PinProps } from "./pin";

vi.mock("./pin-drag", () => ({
  usePinDrag: vi.fn(),
}));

vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: vi.fn(),
}));

function renderPin(overrides: Partial<PinProps> = {}) {
  const dispatch = vi.fn();
  const props: PinProps = {
    pinId: "pin-1",
    title: "Kitchen",
    xPct: 0.5,
    yPct: 0.5,
    pageIndex: 0,
    floorId: "floor-1",
    isSelected: false,
    isPopupOpen: false,
    isDragging: false,
    dragEnabled: true,
    activeTool: "select",
    dispatch,
    onPinMount: vi.fn(),
    ...overrides,
  };

  render(<Pin {...props} />);
  return { dispatch };
}

describe("Pin accessibility", () => {
  afterEach(() => {
    cleanup();
  });

  it("selects the pin from the keyboard", () => {
    const { dispatch } = renderPin();

    fireEvent.keyDown(screen.getByRole("button", { name: "Pin Kitchen" }), {
      key: "Enter",
    });

    expect(dispatch).toHaveBeenCalledWith({ type: "PIN_SELECTED", pinId: "pin-1" });
  });

  it("routes keyboard activation to eraser handling when the eraser tool is active", () => {
    const onEraserClick = vi.fn();
    renderPin({ activeTool: "eraser", onEraserClick });

    fireEvent.keyDown(screen.getByRole("button", { name: "Pin Kitchen" }), {
      key: " ",
    });

    expect(onEraserClick).toHaveBeenCalledWith("pin-1");
  });
});
