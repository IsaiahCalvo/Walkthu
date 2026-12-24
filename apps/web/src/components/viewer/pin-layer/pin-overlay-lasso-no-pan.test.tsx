// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PinOverlay, type PinOverlayInteractionState } from "./pin-overlay";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { SelectionModeProvider } from "../selection/selection-mode";

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  createNodeAction: vi.fn(async () => ({ ok: false })),
  updateNodeAction: vi.fn(async () => ({ ok: true })),
}));

const overlayState: PinOverlayInteractionState = {
  activeTool: "select",
  dragPinId: null,
  openPopupIds: new Set(),
  optimisticPositions: new Map(),
  playbackHighlightedNodeId: null,
  selectedPinIds: new Set(),
};

function renderOverlay(tool: PinOverlayInteractionState["activeTool"], dispatch = vi.fn()) {
  return render(
    <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
      <SelectionModeProvider activeTool={tool} isActive onSelectTool={() => {}}>
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[]}
          overlayState={{ ...overlayState, activeTool: tool }}
          dispatch={dispatch}
          onPinMount={vi.fn()}
        />
      </SelectionModeProvider>
    </ViewerActiveStateProvider>,
  );
}

describe("a finger lasso does not pan the page", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it("marks the page no-pan while Lasso Select is on, so the loop stays where it is drawn", () => {
    window.localStorage.setItem("lastSelectMode", "lasso");
    renderOverlay("select");
    expect(screen.getByTestId("pin-overlay").hasAttribute("data-no-pan")).toBe(true);
  });

  it("leaves one-finger pan alone in Rectangle Select and with the Pan tool", () => {
    window.localStorage.setItem("lastSelectMode", "rectangle");
    renderOverlay("select");
    expect(screen.getByTestId("pin-overlay").hasAttribute("data-no-pan")).toBe(false);
    cleanup();
    window.localStorage.setItem("lastSelectMode", "lasso");
    renderOverlay("pan");
    expect(screen.getByTestId("pin-overlay").hasAttribute("data-no-pan")).toBe(false);
  });
});

describe("on a phone a finger draws the box too", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    Reflect.deleteProperty(window, "matchMedia");
  });

  it("marks the page no-pan in Rectangle Select on a phone screen, as Survey and Drawboard pick with one finger", () => {
    Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: (query: string) => ({
      matches: query.includes("max-device-width: 599px"),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList });
    window.localStorage.setItem("lastSelectMode", "rectangle");
    renderOverlay("select");
    expect(screen.getByTestId("pin-overlay").hasAttribute("data-no-pan")).toBe(true);
    cleanup();
    renderOverlay("pan");
    expect(screen.getByTestId("pin-overlay").hasAttribute("data-no-pan")).toBe(false);
  });
});

it("keeps the pick when a press on one of its dots lets go on the page (Alt-click takes the dot away)", () => {
  const dispatch = vi.fn();
  const { container } = renderOverlay("select", dispatch);
  container.setAttribute("data-page-key", "floor-1:0");
  const dot = document.createElement("button");
  dot.setAttribute("data-poly-vertex", "1");
  container.append(dot);
  const mouse = { pointerId: 1, button: 0, pointerType: "mouse", clientX: 10, clientY: 10 };
  fireEvent.pointerDown(dot, mouse);
  dot.remove();
  fireEvent.pointerUp(screen.getByTestId("pin-overlay"), mouse);
  expect(dispatch).not.toHaveBeenCalledWith({ type: "PIN_DESELECTED" });
  fireEvent.pointerDown(screen.getByTestId("pin-overlay"), mouse);
  fireEvent.pointerUp(screen.getByTestId("pin-overlay"), mouse);
  expect(dispatch).toHaveBeenCalledWith({ type: "PIN_DESELECTED" });
  cleanup();
});
