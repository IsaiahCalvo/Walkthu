// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PageOrderReference } from "@/lib/page-order";
import { useViewerPageOrder } from "./use-viewer-page-order";

vi.mock("@/app/actions/page-order-actions", () => ({
  savePageOrderAction: vi.fn(),
  copyPageAction: vi.fn(),
}));

const floorId = "00000000-0000-4000-8000-00000000000a";
const assetId = "00000000-0000-4000-8000-0000000000a1";
const page = (pageIndex: number, hidden = false): PageOrderReference => ({
  floorId,
  assetId,
  pageIndex,
  ...(hidden ? { hidden: true as const } : {}),
});

describe("useViewerPageOrder", () => {
  it("shows the new order at once and keeps the saved one", async () => {
    let finish!: (value: unknown) => void;
    const save = vi.fn(() => new Promise((resolve) => (finish = resolve)));
    const { result } = renderHook(() =>
      useViewerPageOrder({ walkthroughId: "w", canEdit: true, save: save as never }),
    );
    const next = [page(1), page(0)];
    let saved!: Promise<unknown>;
    act(() => {
      saved = result.current.saveOrder(next);
    });
    expect(result.current.order).toEqual(next);
    expect(result.current.pending).toBe(true);
    expect(save).toHaveBeenCalledWith({ walkthroughId: "w", expectedRevision: 0, order: next });
    await act(async () => {
      finish({ ok: true, order: next, revision: 1 });
      await saved;
    });
    await expect(saved).resolves.toEqual({ ok: true, before: [], after: next });
    expect(result.current.pending).toBe(false);
  });

  it("puts the old order back when the save fails", async () => {
    const save = vi.fn(async () => ({ ok: false as const, reason: "Could not save the page order. Try again." }));
    const { result } = renderHook(() =>
      useViewerPageOrder({ walkthroughId: "w", canEdit: true, initialOrder: [page(0)], save }),
    );
    await act(async () => {
      expect(await result.current.saveOrder([page(0, true), page(1)])).toEqual({ ok: false });
    });
    expect(result.current.order).toEqual([page(0)]);
    expect(result.current.error).toBe("Could not save the page order. Try again.");
    act(() => result.current.clearError());
    expect(result.current.error).toBeNull();
  });

  it("sends a page copy to the copy action, not the plain save", async () => {
    const copied = [page(0), { floorId, assetId, pageIndex: 1000002, sourcePageIndex: 0 }];
    const save = vi.fn();
    const copyPage = vi.fn(async () => ({ ok: true as const, order: copied, revision: 3 }));
    const { result } = renderHook(() =>
      useViewerPageOrder({ walkthroughId: "w", canEdit: true, initialRevision: 2, save, copyPage }),
    );
    const request = { floorId, contentPageIndex: 0, pageIndex: 1000001 };
    const asked = [page(0), { floorId, assetId, pageIndex: 1000001, sourcePageIndex: 0 }];
    await act(async () => {
      expect(await result.current.saveOrder(asked, request)).toMatchObject({ ok: true, after: copied });
    });
    expect(save).not.toHaveBeenCalled();
    expect(copyPage).toHaveBeenCalledWith({ walkthroughId: "w", expectedRevision: 2, order: asked, copy: request });
    // The server may move the copy to a free index; its order wins.
    expect(result.current.order).toEqual(copied);
  });

  it("shows the order that won when another window saved first", async () => {
    const winner = [page(2), page(1), page(0)];
    const save = vi.fn(async () => ({
      ok: false as const,
      conflict: true as const,
      order: winner,
      revision: 7,
      reason: "Pages changed in another window. The latest order is now showing.",
    }));
    const { result } = renderHook(() =>
      useViewerPageOrder({ walkthroughId: "w", canEdit: true, initialRevision: 6, save }),
    );
    await act(async () => {
      await result.current.saveOrder([page(1)]);
    });
    expect(result.current.order).toEqual(winner);
    await act(async () => {
      await result.current.saveOrder([page(0)]);
    });
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ expectedRevision: 7 }));
  });

  it("does nothing for a reader", async () => {
    const save = vi.fn();
    const { result } = renderHook(() =>
      useViewerPageOrder({ walkthroughId: "w", canEdit: false, save }),
    );
    await act(async () => {
      expect(await result.current.saveOrder([page(1)])).toEqual({ ok: false });
    });
    expect(save).not.toHaveBeenCalled();
  });
});
