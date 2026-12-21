// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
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

function renderOverlay(tool: PinOverlayInteractionState["activeTool"]) {
  return render(
    <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
      <SelectionModeProvider activeTool={tool} isActive onSelectTool={() => {}}>
        <PinOverlay
          walkthroughId="walkthrough-1"
          floorId="floor-1"
          pageIndex={0}
          nodes={[]}
          overlayState={{ ...overlayState, activeTool: tool }}
          dispatch={vi.fn()}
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
