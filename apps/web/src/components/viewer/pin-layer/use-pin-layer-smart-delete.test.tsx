// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteNodeAction } from "@/app/actions/node-actions";
import { INITIAL_PIN_STATE } from "./pin-state";
import { usePinLayerSmartDelete } from "./use-pin-layer-smart-delete";

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
}));

vi.mock("@/app/actions/annotation-actions", () => ({
  deleteAnnotationAction: vi.fn(),
}));

vi.mock("@/lib/walkthrough-events", () => ({
  dispatchWalkthroughEvent: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("usePinLayerSmartDelete", () => {
  it("requires confirmation for audited content before full hydration", () => {
    const dispatch = vi.fn();
    const { result } = renderHook(() =>
      usePinLayerSmartDelete({
        walkthroughId: "walk-1",
        nodes: [
          {
            id: "node-1",
            floor_id: "floor-1",
            title: "Content node",
            pageIndex: 0,
            xPct: 10,
            yPct: 10,
            updated_at: "2026-07-12T00:00:00.000Z",
          },
        ],
        nodeMedia: {},
        nodeAudio: {},
        nodeNotes: {},
        nodeContentAudit: {
          "node-1": { mediaCount: 1, audioCount: 0, hasNotes: false },
        },
        nodeContentAuditComplete: true,
        state: INITIAL_PIN_STATE,
        dispatch,
      }),
    );

    act(() => result.current.handleSmartDelete("node-1"));

    expect(dispatch).toHaveBeenCalledWith({
      type: "DELETE_DIALOG_OPENED",
      pinId: "node-1",
    });
    expect(deleteNodeAction).not.toHaveBeenCalled();
  });
});
