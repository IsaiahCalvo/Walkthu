// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import { usePinReducer, type PinLayerState } from "./pin-state";
import { useAnnotationSelectionSync } from "./use-pin-layer-selection-events";

describe("useAnnotationSelectionSync", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("mirrors an external stroke selection into pin-state", () => {
    const dispatch = vi.fn();
    renderHook(() =>
      useAnnotationSelectionSync({
        dispatch,
        selectedAnnotationIds: new Set<string>(),
      }),
    );

    act(() => {
      dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
        annotationIds: ["a1", "a2"],
      });
    });

    expect(dispatch).toHaveBeenCalledWith({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: [],
      annotationIds: ["a1", "a2"],
    });
  });

  it("skips events whose membership already matches pin-state (round-trip guard)", () => {
    const dispatch = vi.fn();
    renderHook(() =>
      useAnnotationSelectionSync({
        dispatch,
        selectedAnnotationIds: new Set(["a1", "a2"]),
      }),
    );

    act(() => {
      dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
        annotationIds: ["a2", "a1"],
      });
    });

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("tracks pin-state updates across rerenders before guarding", () => {
    const dispatch = vi.fn();
    const { rerender } = renderHook(
      ({ ids }: { ids: Set<string> }) =>
        useAnnotationSelectionSync({
          dispatch,
          selectedAnnotationIds: ids,
        }),
      { initialProps: { ids: new Set<string>() } },
    );

    rerender({ ids: new Set(["a1"]) });

    act(() => {
      dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
        annotationIds: ["a1"],
      });
    });
    expect(dispatch).not.toHaveBeenCalled();

    act(() => {
      dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
        annotationIds: [],
      });
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: [],
      annotationIds: [],
    });
  });

  it("re-emits pin-state selection changes to window listeners", () => {
    const received: string[][] = [];
    const remove = addWalkthroughEventListener(
      "walkthrough.annotations.selection.changed",
      (e) => {
        received.push(e.detail?.annotationIds ?? []);
      },
    );

    const { rerender } = renderHook(
      ({ ids }: { ids: Set<string> }) =>
        useAnnotationSelectionSync({
          dispatch: vi.fn(),
          selectedAnnotationIds: ids,
        }),
      { initialProps: { ids: new Set<string>() } },
    );
    rerender({ ids: new Set(["a1"]) });

    expect(received.at(-1)).toEqual(["a1"]);
    remove();
  });

  // Regression: with emit and bridge in separate hooks, the emit effect ran
  // before the guard-ref update, so pin-state's OWN selection change round-
  // tripped through the window event and replaced the selection with
  // pinIds: [] — mixed pin+stroke marquee and Ctrl+A instantly lost their
  // pins. The reducer-integration harness reproduces the exact commit.
  it("keeps marquee-selected pins when annotation membership changes in the same commit", () => {
    let state: PinLayerState | null = null;
    let dispatch: ReturnType<typeof usePinReducer>[1] | null = null;
    renderHook(() => {
      const [s, d] = usePinReducer();
      useAnnotationSelectionSync({
        dispatch: d,
        selectedAnnotationIds: s.selectedAnnotationIds,
      });
      state = s;
      dispatch = d;
    });

    act(() => {
      dispatch!({
        type: "MARQUEE_SELECTION_REPLACED",
        pinIds: ["p1", "p2"],
        annotationIds: ["a1"],
      });
    });

    expect(Array.from(state!.selectedPinIds).sort()).toEqual(["p1", "p2"]);
    expect(Array.from(state!.selectedAnnotationIds)).toEqual(["a1"]);

    // Deselecting annotations only must also leave a pins-only selection.
    act(() => {
      dispatch!({
        type: "MARQUEE_SELECTION_REPLACED",
        pinIds: ["p1", "p2"],
        annotationIds: [],
      });
    });
    expect(Array.from(state!.selectedPinIds).sort()).toEqual(["p1", "p2"]);
    expect(state!.selectedAnnotationIds.size).toBe(0);
  });
});
