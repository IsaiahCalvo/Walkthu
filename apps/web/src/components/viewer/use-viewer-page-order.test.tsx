// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useViewerPageOrder } from "./use-viewer-page-order";
import {
  onPageHistory,
  replayPageHistory,
  registerPageAnnotationGate,
} from "./page-history-bridge";
import type { SavePageOrderResult } from "@/app/actions/page-order-actions";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/page-order-actions", () => ({
  savePageOrderAction: save,
}));
const page = (pageIndex: number) => ({
  floorId: "floor",
  assetId: "asset",
  pageIndex,
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("viewer page order persistence", () => {
  it("optimistically reorders, serializes saves and uses the acknowledged revision", async () => {
    let resolve!: (result: SavePageOrderResult) => void;
    save.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { result, rerender } = renderHook(
      ({ initialOrder }) =>
        useViewerPageOrder({
          walkthroughId: "one",
          initialOrder,
          initialRevision: 0,
          canEdit: true,
        }),
      { initialProps: { initialOrder: [page(0), page(1)] } },
    );
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.saveOrder([page(1), page(0)]);
    });
    expect(result.current.pending).toBe(true);
    expect(result.current.order).toEqual([page(1), page(0)]);
    expect(await result.current.saveOrder([page(0), page(1)])).toBe(false);
    // Secondary payload hydration can supply a fresh array during the save.
    rerender({ initialOrder: [page(0), page(1)] });
    await act(async () => {
      resolve({ ok: true, revision: 1, order: [page(1), page(0)] });
      await pending;
    });
    expect(result.current.pending).toBe(false);
    save.mockResolvedValueOnce({
      ok: true,
      revision: 2,
      order: [page(0), page(1)],
    });
    await act(async () => {
      await result.current.saveOrder([page(0), page(1)]);
    });
    expect(save).toHaveBeenLastCalledWith({
      walkthroughId: "one",
      expectedRevision: 1,
      order: [page(0), page(1)],
    });
  });

  it("records acknowledged changes once and replays them with current revisions without creating new history", async () => {
    const record = vi.fn(),
      unsubscribe = onPageHistory(record);
    try {
      const { result } = renderHook(() =>
        useViewerPageOrder({
          walkthroughId: "history",
          initialOrder: [page(0), page(1)],
          initialRevision: 2,
          canEdit: true,
        }),
      );
      save.mockResolvedValueOnce({
        ok: true,
        order: [page(1), page(0)],
        revision: 3,
      });
      await act(async () => {
        await result.current.saveOrder([page(1), page(0)]);
      });
      expect(record).toHaveBeenCalledExactlyOnceWith({
        walkthroughId: "history",
        before: [page(0), page(1)],
        after: [page(1), page(0)],
      });
      save.mockResolvedValueOnce({
        ok: true,
        order: [page(0), page(1)],
        revision: 4,
      });
      await act(async () => {
        expect(await replayPageHistory("history", [page(0), page(1)])).toBe(
          true,
        );
      });
      expect(save).toHaveBeenLastCalledWith({
        walkthroughId: "history",
        expectedRevision: 3,
        order: [page(0), page(1)],
      });
      expect(record).toHaveBeenCalledTimes(1);
      expect(result.current.order).toEqual([page(0), page(1)]);
    } finally {
      unsubscribe();
    }
  });

  it("waits for annotation writes so page changes cannot lose their shared undo entry", async () => {
    let locked = true;
    const gate = {
      isBusy: () => locked,
      tryAcquire: () => {
        if (locked) return false;
        locked = true;
        return true;
      },
      release: () => {
        locked = false;
      },
    };
    const unregister = registerPageAnnotationGate("gated", gate),
      record = vi.fn(),
      unsubscribe = onPageHistory(() => record(locked));
    try {
      const { result } = renderHook(() =>
        useViewerPageOrder({
          walkthroughId: "gated",
          initialOrder: [page(0), page(1)],
          canEdit: true,
        }),
      );
      await act(async () => {
        expect(await result.current.saveOrder([page(1), page(0)])).toBe(false);
      });
      expect(save).not.toHaveBeenCalled();
      gate.release();
      save.mockResolvedValueOnce({
        ok: true,
        order: [page(1), page(0)],
        revision: 1,
      });
      await act(async () => {
        expect(await result.current.saveOrder([page(1), page(0)])).toBe(true);
      });
      expect(record).toHaveBeenCalledExactlyOnceWith(false);
    } finally {
      unregister();
      unsubscribe();
    }
  });

  it("rolls back a failed save and adopts a conflicting session's confirmed order", async () => {
    const { result } = renderHook(() =>
      useViewerPageOrder({
        walkthroughId: "one",
        initialOrder: [page(0), page(1)],
        canEdit: true,
      }),
    );
    save.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      await result.current.saveOrder([page(1), page(0)]);
    });
    expect(result.current.order).toEqual([page(0), page(1)]);
    expect(result.current.error).toContain("restored");
    save.mockResolvedValueOnce({
      ok: false,
      conflict: true,
      revision: 4,
      order: [page(2), page(0), page(1)],
      reason: "Changed elsewhere",
    });
    await act(async () => {
      await result.current.saveOrder([page(1), page(0)]);
    });
    expect(result.current.order).toEqual([page(2), page(0), page(1)]);
    expect(result.current.error).toBe("Changed elsewhere");
  });

  it("ignores a response from a previous walkthrough and never writes in readonly mode", async () => {
    let resolve!: (result: SavePageOrderResult) => void;
    save.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { result, rerender } = renderHook(
      ({ id, canEdit }) =>
        useViewerPageOrder({
          walkthroughId: id,
          initialOrder: [page(0), page(1)],
          canEdit,
        }),
      { initialProps: { id: "one", canEdit: true } },
    );
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.saveOrder([page(1), page(0)]);
    });
    rerender({ id: "two", canEdit: false });
    await waitFor(() => expect(result.current.pending).toBe(false));
    await act(async () => {
      resolve({ ok: true, revision: 1, order: [page(1), page(0)] });
      await pending;
    });
    expect(result.current.order).toEqual([page(0), page(1)]);
    expect(await result.current.saveOrder([page(1), page(0)])).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
