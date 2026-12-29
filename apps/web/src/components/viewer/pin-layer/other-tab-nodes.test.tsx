// @vitest-environment jsdom

import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const live = vi.hoisted(() => ({ read: vi.fn(), take: (_rows: unknown[]): unknown => undefined }));
vi.mock("@/lib/live-rows", () => ({
  liveClientOrNull: () => ({}),
  followWalkRows: ({ take, again }: { take: typeof live.take; again: (read: unknown) => void }) => {
    live.take = take;
    again(live.read);
    return () => {};
  },
}));

import { queueNodeChange, dropPendingNodeChange } from "./node-change-outbox";
import { useLiveNodes } from "./use-live-nodes";

const W = "walk-1";
const N = "11111111-1111-4111-8111-111111111111";
const KEY = `walkthru:pending-node-changes:${W}#${N}`;
const dispatch = vi.fn();

/** The other tab writes, and this one gets the storage event of it. */
function inOtherTab(write: () => void) {
  const oldValue = window.localStorage.getItem(KEY);
  write();
  window.dispatchEvent(new StorageEvent("storage", { key: KEY, oldValue, newValue: window.localStorage.getItem(KEY) }));
}

beforeEach(() => {
  window.localStorage.clear();
  dispatch.mockClear();
  live.read.mockClear();
  renderHook(() => useLiveNodes({ walkthroughId: W, nodes: [], dispatch, enabled: true }));
});
afterEach(cleanup);

it("shows a Node where another tab moved it with no connection, and reads it once that is sent", () => {
  inOtherTab(() => queueNodeChange(W, N, { fields: { xPct: 0.3, yPct: 0.4 } }));
  expect(dispatch.mock.calls).toEqual([[{ type: "NODE_POSITION_OPTIMISTIC", pinId: N, xPct: 0.3, yPct: 0.4 }]]);
  inOtherTab(() => dropPendingNodeChange(W, N));
  expect(dispatch).toHaveBeenLastCalledWith(
    { type: "NODE_CHANGE_SETTLED", nodeId: N, fields: { xPct: 0.3, yPct: 0.4 }, updatedAt: null });
  expect(live.read).toHaveBeenCalledWith([N]);
});

it("brings a Node back when another tab's delete of it was refused", () => {
  inOtherTab(() => queueNodeChange(W, N, { deleted: true }));
  expect(dispatch).toHaveBeenLastCalledWith({ type: "NODE_DELETED", nodeId: N });
  inOtherTab(() => dropPendingNodeChange(W, N));
  dispatch.mockClear();
  live.take([{ id: N, title: "Node 1", x_pct: 0.1, y_pct: 0.1, updated_at: "2026-12-29T00:00:00.000Z", deleted_at: null }]);
  expect(dispatch).toHaveBeenLastCalledWith({ type: "NODE_RESTORED", nodeId: N });
});
