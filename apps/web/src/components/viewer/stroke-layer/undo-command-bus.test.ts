// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import {
  onAnnotationHistoryRequest,
  onAnnotationHistoryState,
  publishAnnotationHistoryState,
  requestAnnotationHistory,
} from "./undo-command-bus";

describe("annotation history command bus", () => {
  it("routes requests and state only to the exact walkthrough", () => {
    const requestA = vi.fn();
    const requestB = vi.fn();
    const stateA = vi.fn();
    const removeA = onAnnotationHistoryRequest("walk-a", requestA);
    const removeB = onAnnotationHistoryRequest("walk-b", requestB);
    const removeState = onAnnotationHistoryState("walk-a", stateA);
    requestAnnotationHistory("walk-b", "undo");
    publishAnnotationHistoryState("walk-b", {
      canUndo: true,
      canRedo: false,
      busy: false,
    });
    expect(requestA).not.toHaveBeenCalled();
    expect(requestB).toHaveBeenCalledWith("undo");
    expect(stateA).not.toHaveBeenCalled();
    removeA();
    removeB();
    removeState();
  });

  it("fails closed without walkthrough identity", () => {
    const listener = vi.fn();
    expect(onAnnotationHistoryRequest("", listener)).toEqual(expect.any(Function));
    requestAnnotationHistory("", "redo");
    expect(listener).not.toHaveBeenCalled();
  });
});
