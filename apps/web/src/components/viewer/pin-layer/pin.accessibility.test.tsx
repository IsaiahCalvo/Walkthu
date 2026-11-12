// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePinDrag } from "./pin-drag";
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

  it("selects the pin and opens its details from the keyboard", () => {
    const { dispatch } = renderPin();

    fireEvent.keyDown(screen.getByRole("button", { name: "Pin Kitchen" }), {
      key: "Enter",
    });

    expect(dispatch).toHaveBeenCalledWith({ type: "POPUP_OPENED", pinId: "pin-1" });
  });

  it("routes keyboard activation to eraser handling when the eraser tool is active", () => {
    const onEraserClick = vi.fn();
    renderPin({ activeTool: "eraser", onEraserClick });

    fireEvent.keyDown(screen.getByRole("button", { name: "Pin Kitchen" }), {
      key: " ",
    });

    expect(onEraserClick).toHaveBeenCalledWith("pin-1");
  });

  it("renders canonical coordinates in its own page rotation", async () => {
    const wrapper = document.createElement("div");
    wrapper.dataset.pageKey = "floor-1:0";
    wrapper.dataset.pageRotation = "90";
    document.body.append(wrapper);
    const props: PinProps = {
      pinId: "pin-rotated",
      title: "Rotated",
      xPct: 0.2,
      yPct: 0.7,
      pageIndex: 0,
      floorId: "floor-1",
      isSelected: false,
      isPopupOpen: false,
      isDragging: false,
      dragEnabled: true,
      activeTool: "select",
      dispatch: vi.fn(),
      onPinMount: vi.fn(),
    };
    const rendered = render(<Pin {...props} />, { container: wrapper });
    const pin = rendered.getByRole("button", { name: "Pin Rotated" });

    await waitFor(() => {
      expect(Number.parseFloat(pin.style.left)).toBeCloseTo(30);
      expect(Number.parseFloat(pin.style.top)).toBeCloseTo(20);
    });

    wrapper.dataset.pageRotation = "180";
    await waitFor(() => {
      expect(Number.parseFloat(pin.style.left)).toBeCloseTo(80);
      expect(Number.parseFloat(pin.style.top)).toBeCloseTo(30);
    });
  });
});

describe("Pin click after drag", () => {
  afterEach(() => {
    cleanup();
  });

  it("opens the details popup on a normal click", () => {
    const { dispatch } = renderPin();

    fireEvent.click(screen.getByRole("button", { name: "Pin Kitchen" }));

    expect(dispatch).toHaveBeenCalledWith({ type: "POPUP_OPENED", pinId: "pin-1" });
  });

  it("does not open the details popup from the trailing click after a drag", () => {
    const { dispatch } = renderPin();
    const dragHandlers = vi.mocked(usePinDrag).mock.lastCall?.[3];

    dragHandlers?.onDragStart("pin-1");
    fireEvent.click(screen.getByRole("button", { name: "Pin Kitchen" }));

    expect(dispatch).toHaveBeenCalledWith({ type: "DRAG_STARTED", pinId: "pin-1" });
    expect(dispatch).not.toHaveBeenCalledWith({ type: "POPUP_OPENED", pinId: "pin-1" });
  });

  it("does not close an open details popup from the trailing click after a drag", () => {
    const { dispatch } = renderPin({ isPopupOpen: true, isSelected: true });
    const dragHandlers = vi.mocked(usePinDrag).mock.lastCall?.[3];

    dragHandlers?.onDragStart("pin-1");
    fireEvent.click(screen.getByRole("button", { name: "Pin Kitchen" }));

    expect(dispatch).not.toHaveBeenCalledWith({ type: "POPUP_CLOSED", pinId: "pin-1" });
  });

  it("opens the details popup on the next click after a drag", () => {
    const { dispatch } = renderPin();
    const dragHandlers = vi.mocked(usePinDrag).mock.lastCall?.[3];
    const pin = screen.getByRole("button", { name: "Pin Kitchen" });

    dragHandlers?.onDragStart("pin-1");
    fireEvent.click(pin);
    fireEvent.click(pin);

    expect(dispatch).toHaveBeenCalledWith({ type: "POPUP_OPENED", pinId: "pin-1" });
  });
});
