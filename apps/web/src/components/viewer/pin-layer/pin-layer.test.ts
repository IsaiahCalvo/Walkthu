// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { parsePageKey, tapToCanonical, pinScreenStyle } from "./pin-coords";
import { pinReducer, INITIAL_PIN_STATE } from "./pin-state";
import {
  PIN_CIRCLE_CLASS,
  PIN_LABEL_CLASS,
  PIN_HALO_SELECTED_CLASS,
  PIN_HALO_POPUP_CLASS,
} from "./pin-layer-styles";

// ----- Test 2: parsePageKey -----
describe("parsePageKey", () => {
  it("parses a valid page key", () => {
    expect(parsePageKey("floor-abc:3")).toEqual({ floorId: "floor-abc", pageIndex: 3 });
  });

  it("returns null for invalid format", () => {
    expect(parsePageKey("invalid")).toBeNull();
  });

  it("returns null for null/undefined", () => {
    expect(parsePageKey(null)).toBeNull();
    expect(parsePageKey(undefined)).toBeNull();
  });
});

// ----- Test 1 & 12: tapToCanonical, pinScreenStyle -----
// jsdom does not implement document.elementFromPoint — stub it via Object.defineProperty.
describe("tapToCanonical", () => {
  let originalFromPoint: typeof document.elementFromPoint;

  afterEach(() => {
    // Restore original (undefined in jsdom, which is fine)
    Object.defineProperty(document, "elementFromPoint", {
      value: originalFromPoint,
      writable: true,
      configurable: true,
    });
  });

  function stubElementFromPoint(returnVal: Element | null) {
    originalFromPoint = document.elementFromPoint;
    Object.defineProperty(document, "elementFromPoint", {
      value: () => returnVal,
      writable: true,
      configurable: true,
    });
  }

  it("returns null when no [data-page-key] element is under the cursor", () => {
    stubElementFromPoint(null);
    expect(tapToCanonical(100, 200)).toBeNull();
  });

  it("returns canonical coords when a [data-page-key] element is hit", () => {
    const el = document.createElement("div");
    el.dataset.pageKey = "floor-abc:3";
    vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 600,
      right: 400,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    stubElementFromPoint(el);
    // closest("[data-page-key]") returns the element itself since it has the attribute
    vi.spyOn(el, "closest").mockReturnValue(el);

    const result = tapToCanonical(100, 300);
    expect(result).not.toBeNull();
    expect(result!.floorId).toBe("floor-abc");
    expect(result!.pageIndex).toBe(3);
    expect(result!.xPct).toBeCloseTo(0.25);
    expect(result!.yPct).toBeCloseTo(0.5);
  });
});

// ----- Test 12: pinScreenStyle -----
describe("pinScreenStyle", () => {
  it("returns percent-of-page CSS values", () => {
    const style = pinScreenStyle({ xPct: 0.25, yPct: 0.5 });
    expect(style.left).toBe("25%");
    expect(style.top).toBe("50%");
  });
});

// ----- Tests 3-7: pinReducer -----
describe("pinReducer", () => {
  it("has correct initial state", () => {
    const state = INITIAL_PIN_STATE;
    expect(state.selectedPinId).toBeNull();
    expect(state.openPopupIds.size).toBe(0);
    expect(state.sidebarPinId).toBeNull();
    expect(state.drawerOpen).toBe(false);
    expect(state.dragPinId).toBeNull();
  });

  it("PIN_SELECTED sets selectedPinId", () => {
    const next = pinReducer(INITIAL_PIN_STATE, { type: "PIN_SELECTED", pinId: "a" });
    expect(next.selectedPinId).toBe("a");
  });

  it("PIN_DESELECTED clears selectedPinId and leaves openPopupIds unchanged", () => {
    const stateWithPin = pinReducer(INITIAL_PIN_STATE, { type: "PIN_SELECTED", pinId: "a" });
    // Open a popup too to test that it's unchanged
    const stateWithPopup = pinReducer(stateWithPin, { type: "POPUP_OPENED", pinId: "b", multi: true });
    const next = pinReducer(stateWithPopup, { type: "PIN_DESELECTED" });
    expect(next.selectedPinId).toBeNull();
    expect(next.openPopupIds.has("b")).toBe(true);
  });

  it("DRAG_STARTED sets dragPinId; DRAG_ENDED clears it", () => {
    const dragging = pinReducer(INITIAL_PIN_STATE, { type: "DRAG_STARTED", pinId: "a" });
    expect(dragging.dragPinId).toBe("a");
    const ended = pinReducer(dragging, { type: "DRAG_ENDED" });
    expect(ended.dragPinId).toBeNull();
  });

  it("TOOL_CHANGED sets activeTool with no other state changes", () => {
    const prev = { ...INITIAL_PIN_STATE, selectedPinId: "x" };
    const next = pinReducer(prev, { type: "TOOL_CHANGED", tool: "place-node" });
    expect(next.activeTool).toBe("place-node");
    expect(next.selectedPinId).toBe("x");
  });
});

// ----- Tests 8-11: pin-layer-styles -----
describe("pin-layer-styles", () => {
  it("PIN_CIRCLE_CLASS contains required Tailwind fragments", () => {
    expect(PIN_CIRCLE_CLASS).toContain("w-[22px]");
    expect(PIN_CIRCLE_CLASS).toContain("h-[22px]");
    expect(PIN_CIRCLE_CLASS).toContain("border-[3px]");
    expect(PIN_CIRCLE_CLASS).toContain("border-[var(--accent)]");
    expect(PIN_CIRCLE_CLASS).toContain("bg-white");
  });

  it("PIN_LABEL_CLASS contains text-size and background", () => {
    expect(PIN_LABEL_CLASS).toContain("text-[12px]");
    expect(PIN_LABEL_CLASS).toContain("bg-[rgba(255,255,255,0.85)]");
  });

  it("PIN_HALO_SELECTED_CLASS contains selected shadow value", () => {
    // Tailwind arbitrary values encode spaces as underscores; assert either form.
    expect(PIN_HALO_SELECTED_CLASS).toMatch(/0.0.0.4px.rgba\(59,130,246,0\.35\)/);
  });

  it("PIN_HALO_POPUP_CLASS contains popup shadow value", () => {
    // Tailwind arbitrary values encode spaces as underscores; assert either form.
    expect(PIN_HALO_POPUP_CLASS).toMatch(/0.0.0.4px.rgba\(59,130,246,0\.45\)/);
  });
});
