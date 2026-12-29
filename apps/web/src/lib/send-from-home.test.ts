// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const net = vi.hoisted(() => ({ reached: true, tell: () => {}, client: vi.fn() }));
vi.mock("@/lib/server-watch", () => ({
  serverReached: () => net.reached,
  subscribeServerReached: (tell: () => void) => { net.tell = tell; return () => {}; },
}));
vi.mock("@/utils/supabase/client", () => ({ createClient: net.client }));
vi.mock("@/lib/desktop/send-waiting", () => ({ sendWaiting: vi.fn(async () => 0) }));

import { sendWaiting } from "@/lib/desktop/send-waiting";
import { dropPendingMedia, keepPendingMedia } from "@/lib/pending-media";
import { createHomeSender, startSendingFromHome } from "@/lib/send-from-home";
import { waitingWalks } from "@/lib/waiting-walks";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const all = async (ids: readonly string[]) => new Set(ids);

beforeEach(() => {
  net.reached = true;
  window.__walkthroughPayloadRegistry = new Map();
});
afterEach(() => {
  window.localStorage.clear();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("walks with work on this device", () => {
  it("finds every kind of work, and leaves out what only looks like it", async () => {
    const keep = (key: string, value = "x") => window.localStorage.setItem(key, value);
    keep(`walkthru:pending-marks:${id(1)}#m1`);
    keep(`walkthru:pending-nodes:${id(2)}`);
    keep(`walkthru:comment-outbox:${id(3)}`);
    keep(`walkthrough:${id(4)}:node:n1:title`);
    keep(`walkthrough:${id(5)}:notes`);
    keep(`walkthru:layers:${id(6)}`, JSON.stringify({ pending: true }));
    keep(`walkthru:layers:${id(7)}`, JSON.stringify({ pending: false }));
    keep(`walkthrough:${id(8)}:zoom`);
    await keepPendingMedia({ localId: "p1", walkthroughId: id(9), nodeId: null, kind: "photo", file: new File(["a"], "a.jpg") });
    await keepPendingMedia({ localId: "p2", walkthroughId: id(9), nodeId: null, kind: "photo", file: new File(["b"], "b.jpg") });
    expect((await waitingWalks()).sort()).toEqual([1, 2, 3, 4, 5, 6, 9].map(id));
    await dropPendingMedia("p1");
    await dropPendingMedia("p2");
    expect(await waitingWalks()).not.toContain(id(9));
  });
});

describe("sending from Home", () => {
  it("asks the server for nothing while nothing waits, or while it can't be reached", async () => {
    await createHomeSender("me", { waiting: async () => [] }).look();
    net.reached = false;
    await createHomeSender("me", { waiting: async () => [id(1)] }).look();
    expect(net.client).not.toHaveBeenCalled();
    expect(sendWaiting).not.toHaveBeenCalled();
  });

  it("leaves alone a walk that is open, here or in another tab, and one kept whole on the device", async () => {
    window.__walkthroughPayloadRegistry!.set(id(1), {} as never);
    const mayChange = vi.fn(all);
    const sender = createHomeSender("me", { waiting: async () => [1, 2, 3, 4].map(id), open: async () => new Set([id(2)]), mayChange });
    await sender.look(false, new Set([id(3)]));
    expect(mayChange).toHaveBeenCalledWith([id(4)]);
    expect(sendWaiting).toHaveBeenCalledExactlyOnceWith(id(4));
  });

  it("sends only to walks this account may change", async () => {
    const rows = [
      { id: id(1), owner_id: "me", organization_id: null },
      { id: id(2), owner_id: "them", organization_id: null },
      { id: id(3), owner_id: "them", organization_id: null },
    ];
    const isNull = vi.fn();
    const answer = { is: (column: string) => { isNull(column); return isNull.mock.calls.length === 2 ? Promise.resolve({ data: rows, error: null }) : answer; } };
    net.client.mockReturnValue({
      from: () => ({ select: () => ({ in: () => answer }) }),
      rpc: async (_: string, args: { p_walkthrough_id: string }) => ({ data: args.p_walkthrough_id === id(2) ? "editor" : "viewer" }),
    });
    await createHomeSender("me", { waiting: async () => [1, 2, 3, 4].map(id), open: async () => new Set() }).look();
    expect(isNull.mock.calls.flat()).toEqual(["deleted_at", "locked_at"]);
    expect(vi.mocked(sendWaiting).mock.calls.flat()).toEqual([id(1), id(2)]);
  });

  it("tries work that stays less and less, and again once the connection is back", async () => {
    vi.useFakeTimers();
    const send = vi.fn(async () => 1);
    const stop = startSendingFromHome("me", { waiting: async () => [id(1)], open: async () => new Set(), mayChange: all, send });
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(send).toHaveBeenCalledTimes(6);
    net.tell();
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(7);
    stop();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(send).toHaveBeenCalledTimes(7);
  });
});
