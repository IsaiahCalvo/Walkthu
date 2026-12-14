// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import {
  canonicalToDisplayFraction,
  clampCanonicalCoordinate,
  draggedCanonicalCoordinate,
  parsePageKey,
  pinScreenStyle,
  tapToCanonical,
} from "./pin-coords";
import { pinReducer, INITIAL_PIN_STATE } from "./pin-state";
import { advanceDeleteQueue } from "./smart-delete-behavior";
import { nextDefaultNodeTitle } from "./node-default-title";
import {
  PIN_CIRCLE_CLASS,
  PIN_LABEL_CLASS,
  PIN_HALO_SELECTED_CLASS,
  PIN_HALO_POPUP_CLASS,
  PIN_SELECTED_ORBIT_CLASS,
  PIN_OVERLAY_CLASS,
  NODE_Z_ABOVE_MARKS,
  NODE_Z_UNDER_MARKUP,
  composePinBoxShadow,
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

  it("normalizes rotated page taps and rounds at the persistence boundary", () => {
    const el = document.createElement("div");
    el.dataset.pageKey = "floor-rotated:4";
    el.dataset.pageRotation = "90";
    vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
      left: 10,
      top: 20,
      width: 300,
      height: 400,
      right: 310,
      bottom: 420,
      x: 10,
      y: 20,
      toJSON: () => ({}),
    } as DOMRect);
    stubElementFromPoint(el);
    vi.spyOn(el, "closest").mockReturnValue(el);

    expect(tapToCanonical(110, 153.333)).toEqual({
      floorId: "floor-rotated",
      pageIndex: 4,
      xPct: 0.3333,
      yPct: 0.6667,
    });
  });
});

// ----- Test 12: pinScreenStyle -----
describe("pinScreenStyle", () => {
  it("renders one canonical point correctly at each intrinsic page rotation", () => {
    const coord = { xPct: 0.25, yPct: 0.5 };
    expect(pinScreenStyle(coord, 0)).toEqual({ left: "25%", top: "50%" });
    expect(pinScreenStyle(coord, 90)).toEqual({ left: "50%", top: "25%" });
    expect(pinScreenStyle(coord, 180)).toEqual({ left: "75%", top: "50%" });
    expect(pinScreenStyle(coord, 270)).toEqual({ left: "50%", top: "75%" });
  });

  it("maps canonical points into each displayed page rotation", () => {
    const canonical = { xPct: 0.2, yPct: 0.7 };

    expect(canonicalToDisplayFraction(canonical, 0)).toEqual({ xPct: 0.2, yPct: 0.7 });
    expect(canonicalToDisplayFraction(canonical, 90)).toEqual({
      xPct: expect.closeTo(0.3),
      yPct: 0.2,
    });
    expect(canonicalToDisplayFraction(canonical, 180)).toEqual({
      xPct: 0.8,
      yPct: expect.closeTo(0.3),
    });
    expect(canonicalToDisplayFraction(canonical, 270)).toEqual({ xPct: 0.7, yPct: 0.8 });
  });

  it("converts rotated drag deltas back to rounded canonical persistence", () => {
    expect(
      draggedCanonicalCoordinate({
        coord: { pageIndex: 6, xPct: 0.2, yPct: 0.7 },
        dx: 13.333,
        dy: 17.777,
        pageRect: { width: 300, height: 400 },
        rotation: 90,
        halfXFrac: 0,
        halfYFrac: 0,
      }),
    ).toEqual({ pageIndex: 6, xPct: 0.2444, yPct: 0.6556 });
  });

  it("clamps placement in display space before rounded canonical persistence", () => {
    expect(
      clampCanonicalCoordinate({
        coord: { pageIndex: 4, xPct: 0.5, yPct: 0.0033 },
        pageRect: { width: 300, height: 400 },
        rotation: 90,
        halfXFrac: 11 / 300,
        halfYFrac: 11 / 400,
      }),
    ).toEqual({ pageIndex: 4, xPct: 0.5, yPct: 0.0367 });

    expect(
      clampCanonicalCoordinate({
        coord: { pageIndex: 5, xPct: 0.001, yPct: 0.5 },
        pageRect: { width: 612, height: 792 },
        rotation: 0,
        halfXFrac: 11 / 612,
        halfYFrac: 11 / 792,
      }),
    ).toEqual({ pageIndex: 5, xPct: 0.018, yPct: 0.5 });
  });
});

// ----- Tests 3-7: pinReducer -----
describe("pinReducer", () => {
  it("has correct initial state", () => {
    const state = INITIAL_PIN_STATE;
    expect(state.selectedPinId).toBeNull();
    expect(state.selectedAnnotationIds.size).toBe(0);
    expect(state.openPopupIds.size).toBe(0);
    expect(state.drawerOpen).toBe(false);
    expect(state.dragPinId).toBeNull();
    // 03.5-01: restore the line removed by 2855e27 — sidebarPinId starts null.
    expect(state.sidebarPinId).toBeNull();
    // 03.5-03 (D-11): toolbar starts in default loadout, no user lock.
    expect(state.toolbarLoadout).toBe("default");
    expect(state.toolbarLoadoutLockedByUser).toBe(false);
  });

  it("PIN_SELECTED sets selectedPinId", () => {
    const next = pinReducer(INITIAL_PIN_STATE, { type: "PIN_SELECTED", pinId: "a" });
    expect(next.selectedPinId).toBe("a");
    expect(next.selectedPinIds.has("a")).toBe(true);
    expect(next.selectedAnnotationIds.size).toBe(0);
  });

  it("PIN_DESELECTED clears selectedPinId and leaves openPopupIds unchanged", () => {
    const stateWithPin = pinReducer(INITIAL_PIN_STATE, { type: "PIN_SELECTED", pinId: "a" });
    // Open a popup too to test that it's unchanged
    const stateWithPopup = pinReducer(stateWithPin, { type: "POPUP_OPENED", pinId: "b" });
    const next = pinReducer(stateWithPopup, { type: "PIN_DESELECTED" });
    expect(next.selectedPinId).toBeNull();
    expect(next.selectedPinIds.size).toBe(0);
    expect(next.selectedAnnotationIds.size).toBe(0);
    expect(next.openPopupIds.has("b")).toBe(true);
  });

  it("MARQUEE_SELECTION_REPLACED selects every hit pin and keeps the first as primary", () => {
    const next = pinReducer(INITIAL_PIN_STATE, {
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: ["a", "b"],
    });

    expect(next.selectedPinId).toBe("a");
    expect(Array.from(next.selectedPinIds)).toEqual(["a", "b"]);
    expect(next.openPopupIds.size).toBe(0);
  });

  it("MARQUEE_SELECTION_REPLACED can select pins and annotations together", () => {
    const next = pinReducer(INITIAL_PIN_STATE, {
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: ["a", "b"],
      annotationIds: ["stroke-1", "stroke-2"],
    });

    expect(Array.from(next.selectedPinIds)).toEqual(["a", "b"]);
    expect(Array.from(next.selectedAnnotationIds)).toEqual(["stroke-1", "stroke-2"]);
  });

  it("MARQUEE_SELECTION_REPLACED with add mode unions with the existing selection", () => {
    const selected = pinReducer(INITIAL_PIN_STATE, {
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: ["a"],
      annotationIds: ["stroke-1"],
    });
    const next = pinReducer(selected, {
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: ["b"],
      annotationIds: ["stroke-2"],
      selectionMode: "add",
    });

    expect(next.selectedPinId).toBe("a");
    expect(Array.from(next.selectedPinIds)).toEqual(["a", "b"]);
    expect(Array.from(next.selectedAnnotationIds)).toEqual(["stroke-1", "stroke-2"]);
  });

  it("MARQUEE_SELECTION_REPLACED with subtract mode removes hits from the existing selection", () => {
    const selected = pinReducer(INITIAL_PIN_STATE, {
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: ["a", "b"],
      annotationIds: ["stroke-1", "stroke-2"],
    });
    const next = pinReducer(selected, {
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: ["a"],
      annotationIds: ["stroke-2"],
      selectionMode: "subtract",
    });

    expect(next.selectedPinId).toBe("b");
    expect(Array.from(next.selectedPinIds)).toEqual(["b"]);
    expect(Array.from(next.selectedAnnotationIds)).toEqual(["stroke-1"]);
  });

  it("NODE_DELETED removes only that node from a multi-selection", () => {
    const selected = pinReducer(INITIAL_PIN_STATE, {
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: ["a", "b"],
      annotationIds: ["stroke-1"],
    });
    const next = pinReducer(selected, { type: "NODE_DELETED", nodeId: "a" });

    expect(next.selectedPinId).toBeNull();
    expect(Array.from(next.selectedPinIds)).toEqual(["b"]);
    expect(Array.from(next.selectedAnnotationIds)).toEqual(["stroke-1"]);
  });

  it("ANNOTATION_DELETED removes only that annotation from a multi-selection", () => {
    const selected = pinReducer(INITIAL_PIN_STATE, {
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: ["a"],
      annotationIds: ["stroke-1", "stroke-2"],
    });
    const next = pinReducer(selected, {
      type: "ANNOTATION_DELETED",
      annotationId: "stroke-1",
    });

    expect(Array.from(next.selectedPinIds)).toEqual(["a"]);
    expect(Array.from(next.selectedAnnotationIds)).toEqual(["stroke-2"]);
  });

  it("POPUP_OPENED enforces single-popup — opening b closes a", () => {
    const withA = pinReducer(INITIAL_PIN_STATE, { type: "POPUP_OPENED", pinId: "a" });
    expect(withA.openPopupIds.has("a")).toBe(true);
    const withB = pinReducer(withA, { type: "POPUP_OPENED", pinId: "b" });
    expect(withB.openPopupIds.has("a")).toBe(false);
    expect(withB.openPopupIds.has("b")).toBe(true);
    expect(withB.openPopupIds.size).toBe(1);
  });

  it("OPTIMISTIC_NODE_CONFIRMED swaps a temp node for the saved node and keeps the popup open", () => {
    const tempNode = {
      id: "temp-1",
      floor_id: "floor-1",
      title: "New node",
      pageIndex: 0,
      xPct: 0.25,
      yPct: 0.5,
      updated_at: "now",
      nodeTypeId: null,
      created_during_recording_id: null,
    };
    const savedNode = { ...tempNode, id: "real-1", title: "Node 10" };
    let state = pinReducer(INITIAL_PIN_STATE, {
      type: "OPTIMISTIC_NODE_ADDED",
      node: tempNode,
    });
    state = pinReducer(state, { type: "PIN_CREATED_OPEN_POPUP", nodeId: tempNode.id });

    const next = pinReducer(state, {
      type: "OPTIMISTIC_NODE_CONFIRMED",
      tempId: tempNode.id,
      node: savedNode,
    });

    expect(next.optimisticNodes.has(tempNode.id)).toBe(false);
    expect(next.optimisticNodes.get(savedNode.id)).toEqual(savedNode);
    expect(next.openPopupIds.has(savedNode.id)).toBe(true);
    expect(next.selectedPinId).toBe(savedNode.id);
    expect(next.freshNodeId).toBe(savedNode.id);
  });

  it("OPTIMISTIC_NODE_CONFIRMED keeps an in-progress title from the temp node", () => {
    const tempNode = {
      id: "temp-1",
      floor_id: "floor-1",
      title: "New node",
      pageIndex: 0,
      xPct: 0.25,
      yPct: 0.5,
      updated_at: "now",
      nodeTypeId: null,
      created_during_recording_id: null,
    };
    const savedNode = { ...tempNode, id: "real-1", title: "Node 10" };
    let state = pinReducer(INITIAL_PIN_STATE, {
      type: "OPTIMISTIC_NODE_ADDED",
      node: tempNode,
    });
    state = pinReducer(state, {
      type: "NODE_TITLE_OPTIMISTIC",
      pinId: tempNode.id,
      title: "Kitchen RFI",
    });

    const next = pinReducer(state, {
      type: "OPTIMISTIC_NODE_CONFIRMED",
      tempId: tempNode.id,
      node: savedNode,
    });

    expect(next.optimisticNodes.get(savedNode.id)?.title).toBe("Kitchen RFI");
    expect(next.optimisticTitles.has(tempNode.id)).toBe(false);
    expect(next.optimisticTitles.get(savedNode.id)).toBe("Kitchen RFI");
  });

  it("NODE_TITLE_OPTIMISTIC clears fresh rename focus after the user types", () => {
    const state = pinReducer(INITIAL_PIN_STATE, {
      type: "PIN_CREATED_OPEN_POPUP",
      nodeId: "node-1",
    });

    const next = pinReducer(state, {
      type: "NODE_TITLE_OPTIMISTIC",
      pinId: "node-1",
      title: "Kitchen",
    });

    expect(next.freshNodeId).toBeNull();
  });

  it("POPUP_CLOSED clears fresh rename focus and selected Node when the user dismisses the popup (#387)", () => {
    const state = pinReducer(INITIAL_PIN_STATE, {
      type: "PIN_CREATED_OPEN_POPUP",
      nodeId: "node-1",
    });

    const next = pinReducer(state, { type: "POPUP_CLOSED", pinId: "node-1" });

    expect(next.freshNodeId).toBeNull();
    expect(next.selectedPinId).toBeNull();
    expect(next.selectedPinIds.size).toBe(0);
  });

  it("POPUPS_ALL_CLOSED clears fresh rename focus and closed popup selection when Escape closes the popup", () => {
    const state = pinReducer(INITIAL_PIN_STATE, {
      type: "PIN_CREATED_OPEN_POPUP",
      nodeId: "node-1",
    });

    const next = pinReducer(state, { type: "POPUPS_ALL_CLOSED" });

    expect(next.freshNodeId).toBeNull();
    expect(next.selectedPinId).toBeNull();
    expect(next.selectedPinIds.size).toBe(0);
  });

  it("POPUPS_ALL_CLOSED preserves marquee-selected pins when no popup is open", () => {
    const selected = pinReducer(INITIAL_PIN_STATE, {
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: ["node-2", "node-3"],
      annotationIds: [],
    });

    const next = pinReducer(selected, { type: "POPUPS_ALL_CLOSED" });

    expect(next.selectedPinId).toBe("node-2");
    expect(Array.from(next.selectedPinIds)).toEqual(["node-2", "node-3"]);
  });

  it("POPUPS_ALL_CLOSED with keepSelected closes the Node card while keeping the Node selected (#437)", () => {
    const opened = pinReducer(INITIAL_PIN_STATE, {
      type: "POPUP_OPENED",
      pinId: "node-2",
    });

    const next = pinReducer(opened, {
      type: "POPUPS_ALL_CLOSED",
      keepSelected: true,
    });

    expect(next.openPopupIds.size).toBe(0);
    expect(next.freshNodeId).toBeNull();
    expect(next.selectedPinId).toBe("node-2");
    expect(Array.from(next.selectedPinIds)).toEqual(["node-2"]);
  });

  it("OPTIMISTIC_NODE_REMOVED clears temp node UI state when create fails", () => {
    const tempNode = {
      id: "temp-1",
      floor_id: "floor-1",
      title: "New node",
      pageIndex: 0,
      xPct: 0.25,
      yPct: 0.5,
      updated_at: "now",
      nodeTypeId: null,
      created_during_recording_id: null,
    };
    let state = pinReducer(INITIAL_PIN_STATE, {
      type: "OPTIMISTIC_NODE_ADDED",
      node: tempNode,
    });
    state = pinReducer(state, { type: "PIN_CREATED_OPEN_POPUP", nodeId: tempNode.id });

    const next = pinReducer(state, {
      type: "OPTIMISTIC_NODE_REMOVED",
      nodeId: tempNode.id,
    });

    expect(next.optimisticNodes.has(tempNode.id)).toBe(false);
    expect(next.openPopupIds.size).toBe(0);
    expect(next.selectedPinId).toBeNull();
    expect(next.freshNodeId).toBeNull();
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

  // ============================================================================
  // 03.5-01 NEW TESTS — sidebar ↔ drawer mutex + AC #10 lock-in (D-21..D-24)
  // ============================================================================

  it("SIDEBAR_OPENED with pinId='p1' sets sidebarPinId to 'p1' (AC #9)", () => {
    const next = pinReducer(INITIAL_PIN_STATE, { type: "SIDEBAR_OPENED", pinId: "p1" });
    expect(next.sidebarPinId).toBe("p1");
  });

  it("SIDEBAR_OPENED while drawerOpen=true also sets drawerOpen to false (D-35 mutex, AC #11 forward)", () => {
    const withDrawer = { ...INITIAL_PIN_STATE, drawerOpen: true };
    const next = pinReducer(withDrawer, { type: "SIDEBAR_OPENED", pinId: "p1" });
    expect(next.sidebarPinId).toBe("p1");
    expect(next.drawerOpen).toBe(false);
  });

  it("SIDEBAR_CLOSED clears sidebarPinId", () => {
    const withSidebar = { ...INITIAL_PIN_STATE, sidebarPinId: "p1" };
    const next = pinReducer(withSidebar, { type: "SIDEBAR_CLOSED" });
    expect(next.sidebarPinId).toBeNull();
  });

  it("DRAWER_TOGGLED to open while sidebarPinId='p1' clears sidebarPinId (D-35 mutex symmetric, AC #11 reverse)", () => {
    const withSidebar = { ...INITIAL_PIN_STATE, sidebarPinId: "p1" };
    const next = pinReducer(withSidebar, { type: "DRAWER_TOGGLED", force: true });
    expect(next.drawerOpen).toBe(true);
    expect(next.sidebarPinId).toBeNull();
  });

  it("POPUP_OPENED for another Node while the side panel is open moves the panel to it (#1024)", () => {
    const withSidebar = {
      ...INITIAL_PIN_STATE,
      sidebarPinId: "p1",
      selectedPinId: "p1",
      selectedPinIds: new Set(["p1"]),
    };
    const next = pinReducer(withSidebar, { type: "POPUP_OPENED", pinId: "p2" });
    expect(next.sidebarPinId).toBe("p2");
    expect(next.openPopupIds.size).toBe(0);
    expect(next.selectedPinId).toBe("p2");
    expect([...next.selectedPinIds]).toEqual(["p2"]);
  });

  it("POPUP_OPENED with no side panel open still opens the pop-up", () => {
    const next = pinReducer(INITIAL_PIN_STATE, { type: "POPUP_OPENED", pinId: "p2" });
    expect(next.sidebarPinId).toBeNull();
    expect([...next.openPopupIds]).toEqual(["p2"]);
  });

  it("POPUPS_ALL_CLOSED while sidebarPinId='p1' leaves sidebarPinId='p1' (AC #10)", () => {
    const withBoth = {
      ...INITIAL_PIN_STATE,
      sidebarPinId: "p1",
      openPopupIds: new Set<string>(["p2"]),
    };
    const next = pinReducer(withBoth, { type: "POPUPS_ALL_CLOSED" });
    expect(next.openPopupIds.size).toBe(0);
    expect(next.sidebarPinId).toBe("p1");
  });

  // ============================================================================
  // 03.5-03 NEW TESTS — TOOLBAR_LOADOUT_SET / TOOLBAR_LOADOUT_DONE (D-11, AC #5)
  // RESEARCH §H validation map: reducer-level coverage of the loadout state
  // machine. The selectionUpdate→dispatch wiring inside tiptap-toolbar.tsx is
  // verified manually (PLAN-CHECK note 2).
  // ============================================================================

  it("TOOLBAR_LOADOUT_SET with bySelection=true and no user-lock sets loadout to 'table' and leaves lock false", () => {
    const next = pinReducer(INITIAL_PIN_STATE, {
      type: "TOOLBAR_LOADOUT_SET",
      loadout: "table",
      bySelection: true,
    });
    expect(next.toolbarLoadout).toBe("table");
    expect(next.toolbarLoadoutLockedByUser).toBe(false);
  });

  it("TOOLBAR_LOADOUT_SET with bySelection=false (user click Draw) sets loadout to 'draw' and locks toolbarLoadoutLockedByUser=true", () => {
    const next = pinReducer(INITIAL_PIN_STATE, {
      type: "TOOLBAR_LOADOUT_SET",
      loadout: "draw",
    });
    expect(next.toolbarLoadout).toBe("draw");
    expect(next.toolbarLoadoutLockedByUser).toBe(true);
  });

  it("TOOLBAR_LOADOUT_SET with bySelection=true while user-locked is a no-op (Draw lock survives auto-swap)", () => {
    // User clicked Draw → locked.
    const userLocked = pinReducer(INITIAL_PIN_STATE, {
      type: "TOOLBAR_LOADOUT_SET",
      loadout: "draw",
    });
    expect(userLocked.toolbarLoadoutLockedByUser).toBe(true);
    // Cursor enters a table cell → selectionUpdate dispatches with bySelection=true.
    const next = pinReducer(userLocked, {
      type: "TOOLBAR_LOADOUT_SET",
      loadout: "table",
      bySelection: true,
    });
    // No-op: state object identity may change but loadout/lock unchanged.
    expect(next.toolbarLoadout).toBe("draw");
    expect(next.toolbarLoadoutLockedByUser).toBe(true);
  });

  it("TOOLBAR_LOADOUT_DONE returns loadout to 'default' and clears the user-lock", () => {
    const userLocked = pinReducer(INITIAL_PIN_STATE, {
      type: "TOOLBAR_LOADOUT_SET",
      loadout: "draw",
    });
    const next = pinReducer(userLocked, { type: "TOOLBAR_LOADOUT_DONE" });
    expect(next.toolbarLoadout).toBe("default");
    expect(next.toolbarLoadoutLockedByUser).toBe(false);
  });

  it("Initial state: toolbarLoadout='default' and toolbarLoadoutLockedByUser=false", () => {
    // Same assertion as the first test in this describe but kept as the
    // 5th of 5 explicit Plan 03 tests per the plan's task list.
    expect(INITIAL_PIN_STATE.toolbarLoadout).toBe("default");
    expect(INITIAL_PIN_STATE.toolbarLoadoutLockedByUser).toBe(false);
  });

  // ============================================================================
  // 03.5-09c: photo/video upload lifecycle (MEDIA_UPLOAD_*).
  // ============================================================================

  it("MEDIA_UPLOAD_STARTED appends a pending entry under the pinId", () => {
    const next = pinReducer(INITIAL_PIN_STATE, {
      type: "MEDIA_UPLOAD_STARTED",
      pinId: "pin-1",
      upload: { localId: "L1", fileName: "a.jpg", kind: "photo", status: "uploading" },
    });
    expect(next.pendingMediaUploads.get("pin-1")).toEqual([
      { localId: "L1", fileName: "a.jpg", kind: "photo", status: "uploading" },
    ]);
  });

  it("MEDIA_UPLOAD_FAILED flips the matching entry to status='error' with the reason", () => {
    const started = pinReducer(INITIAL_PIN_STATE, {
      type: "MEDIA_UPLOAD_STARTED",
      pinId: "pin-1",
      upload: { localId: "L1", fileName: "a.jpg", kind: "photo", status: "uploading" },
    });
    const failed = pinReducer(started, {
      type: "MEDIA_UPLOAD_FAILED",
      pinId: "pin-1",
      localId: "L1",
      error: "too large",
    });
    expect(failed.pendingMediaUploads.get("pin-1")).toEqual([
      { localId: "L1", fileName: "a.jpg", kind: "photo", status: "error", error: "too large" },
    ]);
  });

  it("MEDIA_UPLOAD_DISMISSED removes the matching entry; map key is dropped when last entry leaves", () => {
    const started = pinReducer(INITIAL_PIN_STATE, {
      type: "MEDIA_UPLOAD_STARTED",
      pinId: "pin-1",
      upload: { localId: "L1", fileName: "a.jpg", kind: "photo", status: "uploading" },
    });
    const dismissed = pinReducer(started, {
      type: "MEDIA_UPLOAD_DISMISSED",
      pinId: "pin-1",
      localId: "L1",
    });
    expect(dismissed.pendingMediaUploads.has("pin-1")).toBe(false);
  });

  it("MEDIA_UPLOAD_RETRY flips a failed entry back to status='uploading' and clears the error", () => {
    let s = INITIAL_PIN_STATE;
    s = pinReducer(s, {
      type: "MEDIA_UPLOAD_STARTED",
      pinId: "pin-1",
      upload: { localId: "L1", fileName: "a.jpg", kind: "photo", status: "uploading" },
    });
    s = pinReducer(s, {
      type: "MEDIA_UPLOAD_FAILED",
      pinId: "pin-1",
      localId: "L1",
      error: "Upload failed: 502",
    });
    s = pinReducer(s, {
      type: "MEDIA_UPLOAD_RETRY",
      pinId: "pin-1",
      localId: "L1",
    });
    expect(s.pendingMediaUploads.get("pin-1")).toEqual([
      { localId: "L1", fileName: "a.jpg", kind: "photo", status: "uploading", error: undefined },
    ]);
  });

  it("MEDIA_UPLOAD_CONFIRMED removes pending entry AND pushes the MediaRecord into confirmedMedia", () => {
    const started = pinReducer(INITIAL_PIN_STATE, {
      type: "MEDIA_UPLOAD_STARTED",
      pinId: "pin-1",
      upload: { localId: "L1", fileName: "a.jpg", kind: "photo", status: "uploading" },
    });
    const record = {
      id: "media-99",
      kind: "photo" as const,
      node_id: "pin-1",
      captured_at_ms: 123,
      storage_path: "",
      signedUrl: "https://example.test/sig",
    };
    const confirmed = pinReducer(started, {
      type: "MEDIA_UPLOAD_CONFIRMED",
      pinId: "pin-1",
      localId: "L1",
      record,
    });
    expect(confirmed.pendingMediaUploads.has("pin-1")).toBe(false);
    expect(confirmed.confirmedMedia.get("pin-1")).toEqual([record]);
  });

  it("MEDIA_UPLOAD_CONFIRMED dedupes by record.id (replay safety)", () => {
    const record = {
      id: "media-99",
      kind: "photo" as const,
      node_id: "pin-1",
      captured_at_ms: 123,
      storage_path: "",
      signedUrl: "https://example.test/sig",
    };
    let s = INITIAL_PIN_STATE;
    s = pinReducer(s, {
      type: "MEDIA_UPLOAD_STARTED",
      pinId: "pin-1",
      upload: { localId: "L1", fileName: "a.jpg", kind: "photo", status: "uploading" },
    });
    s = pinReducer(s, { type: "MEDIA_UPLOAD_CONFIRMED", pinId: "pin-1", localId: "L1", record });
    s = pinReducer(s, {
      type: "MEDIA_UPLOAD_STARTED",
      pinId: "pin-1",
      upload: { localId: "L2", fileName: "b.jpg", kind: "photo", status: "uploading" },
    });
    s = pinReducer(s, { type: "MEDIA_UPLOAD_CONFIRMED", pinId: "pin-1", localId: "L2", record });
    expect(s.confirmedMedia.get("pin-1")).toEqual([record]);
  });

  // ============================================================================
  // Phase 5 Plan 02 — playback highlight transitions
  // ============================================================================

  it("Initial state: playbackHighlightedNodeId is null", () => {
    expect(INITIAL_PIN_STATE.playbackHighlightedNodeId).toBeNull();
  });

  it("PLAYBACK_HIGHLIGHTING_NODE sets playbackHighlightedNodeId to the given nodeId", () => {
    const next = pinReducer(INITIAL_PIN_STATE, {
      type: "PLAYBACK_HIGHLIGHTING_NODE",
      nodeId: "node-42",
    });
    expect(next.playbackHighlightedNodeId).toBe("node-42");
  });

  it("PLAYBACK_HIGHLIGHTING_NODE is a no-op when the same nodeId is already highlighted", () => {
    const first = pinReducer(INITIAL_PIN_STATE, {
      type: "PLAYBACK_HIGHLIGHTING_NODE",
      nodeId: "node-42",
    });
    const second = pinReducer(first, {
      type: "PLAYBACK_HIGHLIGHTING_NODE",
      nodeId: "node-42",
    });
    // Identity preserved — reducer returns the same state object.
    expect(second).toBe(first);
  });

  it("PLAYBACK_HIGHLIGHTING_CLEARED resets playbackHighlightedNodeId to null", () => {
    const highlighted = pinReducer(INITIAL_PIN_STATE, {
      type: "PLAYBACK_HIGHLIGHTING_NODE",
      nodeId: "node-7",
    });
    const cleared = pinReducer(highlighted, { type: "PLAYBACK_HIGHLIGHTING_CLEARED" });
    expect(cleared.playbackHighlightedNodeId).toBeNull();
  });

  it("PLAYBACK_HIGHLIGHTING_CLEARED is a no-op when already cleared", () => {
    const cleared = pinReducer(INITIAL_PIN_STATE, {
      type: "PLAYBACK_HIGHLIGHTING_CLEARED",
    });
    expect(cleared).toBe(INITIAL_PIN_STATE);
  });
});

describe("nextDefaultNodeTitle", () => {
  it("uses Node 1 for the first optimistic node", () => {
    expect(nextDefaultNodeTitle([])).toBe("Node 1");
  });

  it("uses the next walkthrough-wide node number", () => {
    expect(nextDefaultNodeTitle([{ title: "Gate" }, { title: "Door" }])).toBe("Node 3");
  });

  it("never repeats a live name after a Node is deleted", () => {
    expect(nextDefaultNodeTitle([{ title: "Node 1" }, { title: "Node 3" }])).toBe("Node 4");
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

  it("lets Nodes sit above imported PDF marks (z-60) but under a markup tool (z-55)", () => {
    // A z-index on the overlay would trap every Node inside it, under the marks.
    expect(PIN_OVERLAY_CLASS).not.toMatch(/\bz-/);
    expect(NODE_Z_ABOVE_MARKS).toBeGreaterThan(60);
    expect(NODE_Z_UNDER_MARKUP).toBeLessThan(55);
  });

  it("PIN_LABEL_CLASS contains text-size and background", () => {
    expect(PIN_LABEL_CLASS).toContain("text-[12px]");
    expect(PIN_LABEL_CLASS).toContain("bg-[rgba(255,255,255,0.85)]");
  });

  it("PIN_HALO_SELECTED_CLASS contains selected shadow value", () => {
    // Tailwind arbitrary values encode spaces as underscores; assert either form.
    expect(PIN_HALO_SELECTED_CLASS).toContain("rgba(var(--viewer-accent-rgb),0.35)");
  });

  it("PIN_HALO_POPUP_CLASS contains popup shadow value", () => {
    // Tailwind arbitrary values encode spaces as underscores; assert either form.
    expect(PIN_HALO_POPUP_CLASS).toContain("rgba(var(--viewer-accent-rgb),0.45)");
  });

  it("uses a dashed circular orbit for selected icon-only nodes", () => {
    expect(PIN_SELECTED_ORBIT_CLASS).toContain("rounded-full");
    expect(PIN_SELECTED_ORBIT_CLASS).toContain("border-dashed");
    expect(PIN_SELECTED_ORBIT_CLASS).toContain("border-[var(--accent)]");
  });

  it("does not use the old blue glow ring for selection", () => {
    const shadow = composePinBoxShadow({
      isDragging: false,
      isPlaybackHighlighted: false,
    });

    expect(shadow).toBe("none");
  });
});

// ============================================================================
// Phase 03.5-06 / 03.5-09g — computeStage + pickDefaultTab helpers
// Pure functions — no React/DOM. Asserts the three-stage transition rules:
//   - title empty + no content + no activeTab → "compact-pill"
//   - title non-empty + no content + no activeTab → "compact-mid"
//   - any content OR activeTab !== null → "full"
// Plus the default-tab rule: notes wins on reopen with content.
// ============================================================================

import { computeStage, pickDefaultTab } from "./popup";

describe("Phase 03.5-06 computeStage helper (D-01, D-03)", () => {
  it("title empty + no content + no activeTab → 'compact-pill' (stage 1)", () => {
    expect(
      computeStage({
        titleEmpty: true,
        hasMedia: false,
        hasAudio: false,
        hasNotes: false,
        activeTab: null,
      })
    ).toBe("compact-pill");
  });

  it("title non-empty + no content + no activeTab → 'compact-mid' (stage 2 — D-01 default)", () => {
    expect(
      computeStage({
        titleEmpty: false,
        hasMedia: false,
        hasAudio: false,
        hasNotes: false,
        activeTab: null,
      })
    ).toBe("compact-mid");
  });

  it("title empty + hasMedia=true → 'full' (any content forces full regardless of title)", () => {
    expect(
      computeStage({
        titleEmpty: true,
        hasMedia: true,
        hasAudio: false,
        hasNotes: false,
        activeTab: null,
      })
    ).toBe("full");
  });

  it("title empty + activeTab='notes' → 'full' (any tab choice forces full even before typing)", () => {
    expect(
      computeStage({
        titleEmpty: true,
        hasMedia: false,
        hasAudio: false,
        hasNotes: false,
        activeTab: "notes",
      })
    ).toBe("full");
  });

  it("hasNotes=true → 'full' (notes presence forces full regardless of other fields)", () => {
    expect(
      computeStage({
        titleEmpty: false,
        hasMedia: false,
        hasAudio: false,
        hasNotes: true,
        activeTab: null,
      })
    ).toBe("full");
  });
});

describe("Phase 03.5-09g pickDefaultTab — reopen-with-content default", () => {
  it("hasNotes=true → 'notes' (always notes when notes exist)", () => {
    expect(pickDefaultTab({ hasNotes: true, hasMedia: true, hasAudio: true })).toBe("notes");
  });

  it("hasNotes=false + hasMedia=true → 'media'", () => {
    expect(pickDefaultTab({ hasNotes: false, hasMedia: true, hasAudio: true })).toBe("media");
  });

  it("hasNotes=false + hasMedia=false + hasAudio=true → 'audio'", () => {
    expect(pickDefaultTab({ hasNotes: false, hasMedia: false, hasAudio: true })).toBe("audio");
  });

  it("no content → 'notes' (Notes is the default landing tab)", () => {
    expect(pickDefaultTab({ hasNotes: false, hasMedia: false, hasAudio: false })).toBe("notes");
  });
});

// ============================================================================
// Plan 06 NEW TESTS (Tests 26-35)
// ============================================================================

// ----- smart-delete-behavior tests -----
import { hasAnyContent, isNotesEmpty } from "./smart-delete-behavior";

describe("hasAnyContent (Test 26-29)", () => {
  it("returns false when mediaCount=0, audioCount=0, hasNotes=false (Test 26)", () => {
    expect(hasAnyContent({ mediaCount: 0, audioCount: 0, hasNotes: false })).toBe(false);
  });

  it("returns true when mediaCount>0 (Test 27)", () => {
    expect(hasAnyContent({ mediaCount: 1, audioCount: 0, hasNotes: false })).toBe(true);
  });

  it("returns true when audioCount>0 (Test 28)", () => {
    expect(hasAnyContent({ mediaCount: 0, audioCount: 1, hasNotes: false })).toBe(true);
  });

  it("returns true when hasNotes=true (Test 29)", () => {
    expect(hasAnyContent({ mediaCount: 0, audioCount: 0, hasNotes: true })).toBe(true);
  });
});

describe("isNotesEmpty (Test 30)", () => {
  it("returns true for empty string", () => {
    expect(isNotesEmpty("")).toBe(true);
  });

  it("returns true for null", () => {
    expect(isNotesEmpty(null)).toBe(true);
  });

  it("returns true for empty TipTap doc with no content", () => {
    expect(isNotesEmpty('{"type":"doc","content":[]}')).toBe(true);
  });

  it("returns true for single empty paragraph", () => {
    expect(isNotesEmpty('{"type":"doc","content":[{"type":"paragraph"}]}')).toBe(true);
  });

  it("returns false when text node with content exists", () => {
    expect(
      isNotesEmpty(
        '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"hi"}]}]}'
      )
    ).toBe(false);
  });
});

// ----- smart-delete-dialog-styles tests -----
import {
  CONFIRM_DIALOG_CLASS,
  CONFIRM_DELETE_BTN_CLASS,
  CONFIRM_KEEP_BTN_CLASS,
} from "./smart-delete-dialog-styles";

describe("smart-delete-dialog-styles (Tests 31-33)", () => {
  it("CONFIRM_DIALOG_CLASS wears Survey's dialog card: 360px, paper, 10px corners (Test 31)", () => {
    expect(CONFIRM_DIALOG_CLASS).toContain("w-[360px]");
    expect(CONFIRM_DIALOG_CLASS).toContain("bg-[var(--paper)]");
    expect(CONFIRM_DIALOG_CLASS).toContain("rounded-[10px]");
  });

  it("CONFIRM_DELETE_BTN_CLASS is the shared danger button (Test 32)", () => {
    expect(CONFIRM_DELETE_BTN_CLASS).toContain("bg-[var(--danger-fill)]");
    expect(CONFIRM_DELETE_BTN_CLASS).toContain("text-[var(--on-destructive)]");
  });

  it("CONFIRM_KEEP_BTN_CLASS is the shared ghost button with a border (Test 33)", () => {
    expect(CONFIRM_KEEP_BTN_CLASS).toContain("border");
  });
});

// ----- reducer: DELETE_DIALOG_OPENED / DELETE_DIALOG_CLOSED (Tests 34-35) -----
describe("pinReducer — delete dialog actions (Tests 34-35)", () => {
  it("DELETE_DIALOG_OPENED sets deleteDialogPinId (Test 34)", () => {
    const next = pinReducer(INITIAL_PIN_STATE, { type: "DELETE_DIALOG_OPENED", pinId: "a" });
    expect(next.deleteDialogPinId).toBe("a");
  });

  it("DELETE_DIALOG_CLOSED sets deleteDialogPinId to null (Test 35)", () => {
    const withOpen = pinReducer(INITIAL_PIN_STATE, { type: "DELETE_DIALOG_OPENED", pinId: "a" });
    const next = pinReducer(withOpen, { type: "DELETE_DIALOG_CLOSED" });
    expect(next.deleteDialogPinId).toBeNull();
  });
});

describe("advanceDeleteQueue", () => {
  it("removes the handled node and opens the next content node", () => {
    expect(advanceDeleteQueue(["a", "b", "c"], "a")).toEqual({
      remaining: ["b", "c"],
      nextPinId: "b",
    });
  });

  it("returns no next pin after the final queued node is handled", () => {
    expect(advanceDeleteQueue(["c"], "c")).toEqual({
      remaining: [],
      nextPinId: null,
    });
  });
});

// ============================================================================
// Plan 08 Task 2 NEW TESTS: audio modal reducer actions
// ============================================================================

describe("pinReducer — audio modal actions (Plan 08 Task 2)", () => {
  it("AUDIO_MODAL_OPENED sets audioModalPinId", () => {
    const next = pinReducer(INITIAL_PIN_STATE, { type: "AUDIO_MODAL_OPENED", pinId: "a" });
    expect(next.audioModalPinId).toBe("a");
  });

  it("AUDIO_MODAL_CLOSED sets audioModalPinId to null", () => {
    const withOpen = pinReducer(INITIAL_PIN_STATE, { type: "AUDIO_MODAL_OPENED", pinId: "a" });
    const next = pinReducer(withOpen, { type: "AUDIO_MODAL_CLOSED" });
    expect(next.audioModalPinId).toBeNull();
  });

  it("INITIAL_PIN_STATE has audioModalPinId null", () => {
    expect(INITIAL_PIN_STATE.audioModalPinId).toBeNull();
  });
});

// ============================================================================
// Plan 08 Task 1 NEW TESTS: audio-recorder formatDuration + carousel-styles
// ============================================================================

import { formatDuration } from "./audio-recorder";
import {
  CAROUSEL_THUMB_COMPACT_CLASS,
  CAROUSEL_THUMB_FULL_CLASS,
} from "./carousel-styles";

describe("formatDuration (Plan 08)", () => {
  it("formats 0ms as '00:00'", () => {
    expect(formatDuration(0)).toBe("00:00");
  });

  it("formats 65000ms as '01:05'", () => {
    expect(formatDuration(65000)).toBe("01:05");
  });

  it("formats 3661000ms as '61:01' (no hours, just minute overflow)", () => {
    expect(formatDuration(3661000)).toBe("61:01");
  });

  it("formats 59999ms (rounds down) as '00:59'", () => {
    expect(formatDuration(59999)).toBe("00:59");
  });
});

describe("carousel-styles (Plan 08)", () => {
  it("CAROUSEL_THUMB_COMPACT_CLASS contains 56px", () => {
    expect(CAROUSEL_THUMB_COMPACT_CLASS).toContain("56px");
  });

  it("CAROUSEL_THUMB_FULL_CLASS contains 80px", () => {
    expect(CAROUSEL_THUMB_FULL_CLASS).toContain("80px");
  });
});

// ============================================================================
// TipTap toolbar — default-loadout button shape
// Originally Plan 07 (Phase 03) tests; updated by Phase 03.5-03 (D-04/D-05/D-06/
// D-07/D-08/D-09/D-11) when the toolbar was rewritten as loadout-aware.
// The arrays exported from tiptap-toolbar.tsx now describe ONLY the default
// loadout (Table and Draw loadouts have their own button rows in the component
// — covered by manual smoke per PLAN-CHECK note 2).
// ============================================================================

import { TIPTAP_COMPACT_BUTTONS, TIPTAP_FULL_BUTTONS } from "./tiptap-toolbar";

describe("TipTap toolbar — compact default-loadout buttons", () => {
  // 03.5-09 polish: popup compact density is text-only — bold, italic,
  // underline, strikethrough, bullet, numbered list. No table/image/
  // video/draw/highlight/checklist/alignment in popup. User must expand
  // to the per-node sidebar for richer features.
  it("TIPTAP_COMPACT_BUTTONS has exactly 6 buttons (text-only spec)", () => {
    expect(TIPTAP_COMPACT_BUTTONS.length).toBe(6);
  });

  it("TIPTAP_COMPACT_BUTTONS ids are bold/italic/underline/strike/bullet/ordered (text-only)", () => {
    expect(TIPTAP_COMPACT_BUTTONS.map((b) => b.id)).toEqual([
      "bold",
      "italic",
      "underline",
      "strike",
      "bullet-list",
      "ordered-list",
    ]);
  });

  it("TIPTAP_COMPACT_BUTTONS aria-labels are correct", () => {
    const byId = Object.fromEntries(TIPTAP_COMPACT_BUTTONS.map((b) => [b.id, b]));
    expect(byId["bold"].ariaLabel).toBe("Toggle bold");
    expect(byId["italic"].ariaLabel).toBe("Toggle italic");
    expect(byId["underline"].ariaLabel).toBe("Toggle underline");
    expect(byId["strike"].ariaLabel).toBe("Toggle strikethrough");
    expect(byId["bullet-list"].ariaLabel).toBe("Toggle bullet list");
    expect(byId["ordered-list"].ariaLabel).toBe("Toggle numbered list");
  });
});

describe("TipTap toolbar — full default-loadout buttons", () => {
  it("TIPTAP_FULL_BUTTONS has 13 buttons (marks + alignment + lists + checklist + insert-table)", () => {
    expect(TIPTAP_FULL_BUTTONS.length).toBe(13);
  });

  it("TIPTAP_FULL_BUTTONS ids match D-04/D-05/D-06/D-07/D-08/D-09 order", () => {
    expect(TIPTAP_FULL_BUTTONS.map((b) => b.id)).toEqual([
      "bold",
      "italic",
      "underline",
      "strike",
      "highlight",
      "align-left",
      "align-center",
      "align-right",
      "align-justify",
      "bullet-list",
      "ordered-list",
      "task-list",
      "insert-table",
    ]);
  });

  it("TIPTAP_FULL_BUTTONS align aria-labels are correct", () => {
    const byId = Object.fromEntries(TIPTAP_FULL_BUTTONS.map((b) => [b.id, b]));
    expect(byId["align-left"].ariaLabel).toBe("Align text left");
    expect(byId["align-center"].ariaLabel).toBe("Align text center");
    expect(byId["align-right"].ariaLabel).toBe("Align text right");
    expect(byId["align-justify"].ariaLabel).toBe("Align text justify");
  });
});

// ============================================================================
// Plan 05 NEW TESTS (Tests 16-25)
// ============================================================================

// ----- popup-styles tests -----
import {
  POPUP_CARD_CLASS,
  POPUP_CARD_STAGE_CLASS,
  POPUP_HEAD_CLASS,
  POPUP_BTN_GHOST_CLASS,
  POPUP_TAIL_FILL,
} from "./popup-styles";

describe("popup-styles", () => {
  it("POPUP_CARD_CLASS contains base fragments (no width — width is now stage-driven per Plan 06)", () => {
    expect(POPUP_CARD_CLASS).toContain("bg-[var(--surface-card)]");
    expect(POPUP_CARD_CLASS).toContain("shadow-[var(--shadow-float)]");
    expect(POPUP_CARD_CLASS).toContain("border-[var(--divider-on-surface)]");
    // #911: the width never animates. It changes at once between stages and
    // the card opens from its old bounds on a clip glide (use-popup-glide.ts,
    // popup-width-glide.test.tsx). Colour and opacity transitions stay allowed.
    expect(POPUP_CARD_CLASS).not.toMatch(/transition-\[[^\]]*\bwidth\b[^\]]*\]|transition-all/);
  });

  // 03.5-09 polish round 5: pill 200 → 160, mid/full 280 → 220.
  it("POPUP_CARD_STAGE_CLASS — compact-pill is 160px rounded-full", () => {
    expect(POPUP_CARD_STAGE_CLASS["compact-pill"]).toContain("w-[160px]");
    expect(POPUP_CARD_STAGE_CLASS["compact-pill"]).toContain("rounded-full");
  });

  it("POPUP_CARD_STAGE_CLASS — compact-mid + full share 220px width (Pitfall 7 mitigation)", () => {
    expect(POPUP_CARD_STAGE_CLASS["compact-mid"]).toContain("w-[220px]");
    expect(POPUP_CARD_STAGE_CLASS["compact-mid"]).toContain("rounded-[8px]");
    expect(POPUP_CARD_STAGE_CLASS["full"]).toContain("w-[220px]");
    expect(POPUP_CARD_STAGE_CLASS["full"]).toContain("rounded-[8px]");
  });

  it("POPUP_HEAD_CLASS contains required fragments (Test 2)", () => {
    expect(POPUP_HEAD_CLASS).not.toContain("bg-[var(--surface-section)]");
    expect(POPUP_HEAD_CLASS).toContain("border-b-[1px]");
    expect(POPUP_HEAD_CLASS).toContain("border-[var(--divider-on-surface)]");
  });

  it("POPUP_BTN_GHOST_CLASS contains required fragments (Test 3)", () => {
    expect(POPUP_BTN_GHOST_CLASS).toContain("text-[12px]");
    expect(POPUP_BTN_GHOST_CLASS).toContain("text-[var(--text-on-surface)]");
    expect(POPUP_BTN_GHOST_CLASS).toContain("hover:bg-[var(--surface-hover)]");
  });

  it("POPUP_TAIL_FILL exports the card surface color (Test 10)", () => {
    expect(POPUP_TAIL_FILL).toBe("var(--surface-card)");
  });
});

// ----- pin-draft-persistence tests -----
import { draftKey, readDraft, writeDraft, clearDraft } from "./pin-draft-persistence";

describe("pin-draft-persistence — draftKey (Test 6)", () => {
  it("draftKey.node returns correct key for title", () => {
    expect(draftKey.node("w1", "n1", "title")).toBe("walkthrough:w1:node:n1:title");
  });

  it("draftKey.node returns correct key for notes", () => {
    expect(draftKey.node("w1", "n1", "notes")).toBe("walkthrough:w1:node:n1:notes");
  });

  it("draftKey.drawer returns correct key", () => {
    expect(draftKey.drawer("w1")).toBe("walkthrough:w1:notes");
  });
});

describe("pin-draft-persistence — readDraft in non-browser env (Test 7)", () => {
  it("returns null when window is undefined (SSR scenario)", () => {
    // We can't actually remove window in jsdom; but the function is resilient to
    // localStorage throwing, and the SSR path is covered by the guard in the source.
    // This test verifies the localStorage get() path returns the stored value.
    const key = "test:ssr:check";
    // Make sure nothing is stored
    window.localStorage.removeItem(key);
    const result = readDraft(key);
    expect(result).toBeNull();
  });
});

describe("pin-draft-persistence — round-trip (Tests 8-9)", () => {
  const testKey = "walkthrough:test:node:abc:title";

  beforeEach(() => {
    window.localStorage.removeItem(testKey);
  });

  afterEach(() => {
    window.localStorage.removeItem(testKey);
  });

  it("writeDraft then readDraft round-trips a string (Test 8)", () => {
    writeDraft(testKey, "Hello world");
    expect(readDraft(testKey)).toBe("Hello world");
  });

  it("clearDraft removes the key (Test 9)", () => {
    writeDraft(testKey, "Some text");
    clearDraft(testKey);
    expect(readDraft(testKey)).toBeNull();
  });
});
