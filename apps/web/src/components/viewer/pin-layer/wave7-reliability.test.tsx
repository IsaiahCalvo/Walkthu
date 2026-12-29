// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  createNodeAction: vi.fn(),
  updateNodeAction: vi.fn(),
  deleteNodeAction: vi.fn(),
  resendDrafts: vi.fn(async () => 0),
}));

vi.mock("@/app/actions/node-actions", () => ({
  createNodeAction: mocks.createNodeAction,
  updateNodeAction: mocks.updateNodeAction,
  deleteNodeAction: mocks.deleteNodeAction,
}));

vi.mock("./draft-resend", () => ({
  resendDrafts: mocks.resendDrafts,
}));

vi.mock("@/lib/pending-media", () => ({
  listPendingMedia: vi.fn(async () => []),
  hearMediaGone: () => () => {},
}));

vi.mock("./media-upload-or-keep", () => ({
  flushPendingMedia: vi.fn(async () => 0),
}));

vi.mock("./global-media-outbox", () => ({
  flushPendingGlobalMedia: vi.fn(async () => 0),
}));

import {
  keepPendingNode,
  listPendingNodes,
  removePendingNodeRecord,
} from "./node-outbox";
import {
  listPendingNodeChanges,
  queueNodeChange,
  saveNodeChange,
} from "./node-change-outbox";
import { PENDING_NODE_RETRY_MS, usePendingNodes } from "./use-pending-nodes";

describe("Walkthru Wave 7 reliability fixes (#375, #377)", () => {
  const originalOnLine = Object.getOwnPropertyDescriptor(
    window.navigator,
    "onLine",
  );

  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      get: () => true,
    });
  });

  afterEach(() => {
    window.localStorage.clear();
    if (originalOnLine) {
      Object.defineProperty(window.navigator, "onLine", originalOnLine);
    }
  });

  it("removePendingNodeRecord removes only the pending create while preserving queued edits (#375)", () => {
    keepPendingNode({
      tempId: "temp-1",
      clientId: "client-1",
      walkthroughId: "wt-1",
      floorId: "fl-1",
      pageIndex: 0,
      xPct: 0.25,
      yPct: 0.5,
      nodeTypeId: null,
      title: "Node 1",
      placedAt: "2026-11-26T00:00:00Z",
    });
    queueNodeChange("wt-1", "temp-1", { fields: { title: "Renamed Node 1" } });

    removePendingNodeRecord("wt-1", "temp-1");

    expect(listPendingNodes("wt-1")).toHaveLength(0);
    expect(listPendingNodeChanges("wt-1")).toEqual([
      { nodeId: "temp-1", fields: { title: "Renamed Node 1" } },
    ]);
  });

  it("saveNodeChange queues an offline Node rename immediately without waiting on network (#377)", async () => {
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      get: () => false,
    });

    const result = await saveNodeChange("wt-1", "node-1", {
      title: "Offline Zorvel Node",
    });

    expect(result.ok).toBe(true);
    expect("queued" in result && result.queued).toBe(true);
    expect(mocks.updateNodeAction).not.toHaveBeenCalled();
    expect(listPendingNodeChanges("wt-1")).toEqual([
      { nodeId: "node-1", fields: { title: "Offline Zorvel Node" } },
    ]);
  });

  it("usePendingNodes warns on beforeunload when pending creates exist and always flushes drafts (#375, #377)", async () => {
    keepPendingNode({
      tempId: "temp-2",
      clientId: "client-2",
      walkthroughId: "wt-2",
      floorId: "fl-1",
      pageIndex: 0,
      xPct: 0.1,
      yPct: 0.2,
      nodeTypeId: null,
      title: "Node 2",
      placedAt: "2026-11-26T00:00:00Z",
    });
    // Keep the flush pending so pendingNodes stays non-empty during beforeunload
    mocks.createNodeAction.mockReturnValue(new Promise(() => {}));

    const dispatch = vi.fn();
    renderHook(() =>
      usePendingNodes({ walkthroughId: "wt-2", dispatch, enabled: true }),
    );

    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("usePendingNodes flushes title/note drafts even when no new nodes are pending (#377)", async () => {
    const dispatch = vi.fn();
    renderHook(() =>
      usePendingNodes({ walkthroughId: "wt-3", dispatch, enabled: true }),
    );

    await vi.waitFor(() => {
      expect(mocks.resendDrafts).toHaveBeenCalledWith("wt-3");
    });
  });

  it("usePendingNodes sends a change kept during a server stall without waiting for a reload (#1107)", async () => {
    vi.useFakeTimers();
    try {
      // The first try found the server unreachable while the device stayed online.
      queueNodeChange("wt-4", "node-4", { fields: { title: "CAM1" } });
      mocks.updateNodeAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      mocks.updateNodeAction.mockResolvedValue({ ok: true, updatedAt: "2026-12-17T00:00:00Z" });
      renderHook(() => usePendingNodes({ walkthroughId: "wt-4", dispatch: vi.fn(), enabled: true }));
      await vi.advanceTimersByTimeAsync(0);
      expect(listPendingNodeChanges("wt-4")).toHaveLength(1);

      const { flushPendingMedia } = await import("./media-upload-or-keep");
      const mediaFlushes = vi.mocked(flushPendingMedia).mock.calls.length;
      await vi.advanceTimersByTimeAsync(PENDING_NODE_RETRY_MS);
      expect(listPendingNodeChanges("wt-4")).toEqual([]);
      // The retry sends Node changes only, never photos or videos again.
      expect(vi.mocked(flushPendingMedia).mock.calls.length).toBe(mediaFlushes);
      expect(mocks.updateNodeAction).toHaveBeenCalledTimes(2);
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
