// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Pin, type PinProps } from "./pin";

vi.mock("./pin-drag", () => ({
  usePinDrag: vi.fn(),
}));

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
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

  it("asks the engine's touch pan to leave a finger tap on it alone (KAL-959)", () => {
    renderPin();
    // Without it, Survey's PdfjsViewerContainer preventDefaults the touch
    // start, the browser sends no click, and a tapped Node never opens.
    expect(screen.getByRole("button", { name: "Node Kitchen" }).getAttribute("data-pan-interactive")).toBe("true");
  });

  it("selects the pin and opens its details from the keyboard", () => {
    const { dispatch } = renderPin();

    fireEvent.keyDown(screen.getByRole("button", { name: "Node Kitchen" }), {
      key: "Enter",
    });

    expect(dispatch).toHaveBeenCalledWith({ type: "POPUP_OPENED", pinId: "pin-1" });
  });

  it("routes keyboard activation to eraser handling when the eraser tool is active", () => {
    const onEraserClick = vi.fn();
    renderPin({ activeTool: "eraser", onEraserClick });

    fireEvent.keyDown(screen.getByRole("button", { name: "Node Kitchen" }), {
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
    const pin = rendered.getByRole("button", { name: "Node Rotated" });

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
