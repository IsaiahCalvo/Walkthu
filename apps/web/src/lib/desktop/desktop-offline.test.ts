// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./send-waiting", () => ({ countUnsent: vi.fn(), readComments: vi.fn(), sendWaiting: vi.fn() }));
vi.mock("@/app/actions/audio-actions", () => ({ getSignedReadUrlForRecordingAction: vi.fn() }));

import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { DESKTOP_SAVED_EVENT, desktopHooks } from "./desktop-app";
import { REFRESH_AFTER_MS, REFRESH_EVERY_MS, startDesktopOffline } from "./desktop-offline";
import type { KeptWalks } from "./kept-walks";
import { setNewWalks } from "./new-walk-list";

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const save = (walkthroughId: string | null, parts = ["details"]) =>
  window.dispatchEvent(new CustomEvent(DESKTOP_SAVED_EVENT, { detail: { walkthroughId, parts } }));

let stop = () => {};
function setUp(keepsOpened = true) {
  const walks: Record<string, { openedAt: number; files: object; behind?: boolean; pinned?: boolean }> = {};
  const unsent: Record<string, number> = {};
  const state = { answers: true };
  const kept = {
    list: async () => ({ owner: "me", walks }),
    opened: vi.fn(async (id: string) => void (walks[id] ??= { openedAt: 1, files: {}, behind: true })),
    behind: vi.fn(async (id: string) => void (walks[id].behind = true)),
    upToDate: vi.fn(async (id: string) => void delete walks[id].behind),
    refresh: vi.fn(async () => state.answers),
    keep: vi.fn(async () => state.answers),
    has: async () => false,
    isGone: vi.fn(async () => true),
    drop: vi.fn(async (id: string) => void delete walks[id]),
    nameOf: async (id: string) => `Walk ${id}`,
    pin: vi.fn(async (id: string) => void (walks[id].pinned = true)),
  };
  const fresh = new Set<string>();
  const newWalks = {
    start: vi.fn(async () => {}),
    waiting: async () => [...fresh],
    add: vi.fn(async () => ({ ok: true as const, walkthroughId: "n1", floorId: "f1", waiting: true })),
    drop: vi.fn(async () => {}),
    send: vi.fn(async (id: string) => {
      if (!state.answers) return false;
      fresh.delete(id);
      setNewWalks([]);
      return true;
    }),
  };
  const env = {
    kept: kept as unknown as KeptWalks,
    newWalks,
    answers: vi.fn(async () => state.answers),
    count: async (id: string) => unsent[id] ?? 0,
    send: vi.fn(async (id: string) => (unsent[id] = 0)),
    isOpen: () => true,
    comments: vi.fn(async () => {}),
    others: { look: vi.fn(async () => {}), stop: vi.fn() },
    keepsOpened,
  };
  const offline = startDesktopOffline("me", env);
  stop = offline.stop;
  return { offline, walks, unsent, state, kept, env, fresh, newWalks };
}

const worker = new EventTarget();
beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(window.navigator, "serviceWorker", { configurable: true, value: worker });
});
afterEach(() => {
  stop();
  expect(desktopHooks).toEqual({});
  vi.useRealTimers();
});

describe("the desktop app's offline side", () => {
  it("keeps the walk on screen, quietly after it opened", async () => {
    const { offline, kept, walks } = setUp();
    offline.show("w1");
    await wait(0);
    expect(kept.opened).toHaveBeenCalledWith("w1");
    expect(kept.keep).not.toHaveBeenCalled();
    await wait(2_000);
    expect(kept.keep).toHaveBeenCalledOnce();
    expect(walks.w1.behind).toBeUndefined();
  });

  it("asks the server for nothing while nothing waits", async () => {
    const { offline, env, kept } = setUp();
    offline.show("w1");
    await wait(10 * 60_000);
    expect(env.answers).not.toHaveBeenCalled();
    expect(env.send).not.toHaveBeenCalled();
    expect(kept.refresh).not.toHaveBeenCalled();
    expect(kept.keep).toHaveBeenCalledOnce();
  });

  it("reads a walk again a few seconds after the last save, at most every 30 seconds", async () => {
    const { walks, kept } = setUp();
    walks.w1 = { openedAt: 1, files: {} };
    save("w1");
    await wait(1_000);
    save("w1", ["marks"]);
    await wait(REFRESH_AFTER_MS - 100);
    expect(kept.refresh).not.toHaveBeenCalled();
    await wait(200);
    expect(kept.refresh.mock.calls).toEqual([["w1", ["details", "marks"]]]);
    // A minute of a save every second.
    for (let second = 0; second < 60; second += 1) {
      save("w1");
      await wait(1_000);
    }
    expect(kept.refresh.mock.calls.length).toBeLessThanOrEqual(1 + 60_000 / REFRESH_EVERY_MS);
    save("never opened here");
    await wait(60_000);
    expect(kept.refresh.mock.calls.flat()).not.toContain("never opened here");
  });

  it("sends what waits in every walk once the server answers, not before", async () => {
    const { walks, unsent, state, env } = setUp();
    walks.w1 = walks.w2 = { openedAt: 1, files: {} };
    unsent.w1 = 2;
    state.answers = false;
    await wait(60_000);
    expect(env.answers).toHaveBeenCalled();
    expect(env.send).not.toHaveBeenCalled();
    state.answers = true;
    window.dispatchEvent(new Event("online"));
    await wait(0);
    expect(env.send.mock.calls).toEqual([["w1"]]);
    await wait(60_000);
    expect(env.send).toHaveBeenCalledOnce();
  });

  it("reads a walk again once its work was sent without it being on show (KAL-1017)", async () => {
    const { offline, walks, unsent, kept, env } = setUp();
    walks.w1 = { openedAt: 1, files: {} };
    walks.w2 = { openedAt: 1, files: {} };
    walks.w3 = { openedAt: 1, files: {} };
    unsent.w1 = 2; // Sent from here.
    unsent.w2 = 1; // Its own tab, behind another, sends it.
    env.send.mockImplementation(async (id) => (id === "w1" ? (unsent.w1 = 0) : unsent[id]));
    await wait(0);
    offline.show(null);
    unsent.w2 = 0;
    await wait(10_000);
    expect(kept.behind.mock.calls.flat().sort()).toEqual(["w1", "w2"]);
    await wait(REFRESH_AFTER_MS + 100);
    expect((kept.refresh.mock.calls as unknown[][]).map((call) => call[0]).sort()).toEqual(["w1", "w2"]);
    await wait(5 * 60_000);
    expect(kept.refresh).toHaveBeenCalledTimes(2);
  });

  it("does not read a walk over and over for work that never goes up", async () => {
    const { walks, unsent, kept, env } = setUp();
    walks.w1 = { openedAt: 1, files: {} };
    unsent.w1 = 1;
    env.send.mockImplementation(async () => 1);
    await wait(30 * 60_000);
    expect(env.send).toHaveBeenCalled();
    expect(kept.refresh).not.toHaveBeenCalled();
  });

  it("sends a new walk before what was made in it", async () => {
    const { offline, walks, unsent, env, fresh, newWalks } = setUp();
    walks.n1 = { openedAt: 1, files: {}, behind: true };
    unsent.n1 = 2;
    fresh.add("n1");
    setNewWalks([{ id: "n1" } as never]);
    env.send.mockImplementationOnce(async (id) => {
      expect(fresh.size).toBe(0);
      return (unsent[id] = 0);
    });
    await offline.look(true);
    expect(newWalks.send).toHaveBeenCalledOnce();
    expect(env.send).toHaveBeenCalledWith("n1");
  });

  it("sends nothing of a new walk the server still doesn't have", async () => {
    const { offline, walks, unsent, env, fresh, newWalks, kept } = setUp();
    walks.n1 = { openedAt: 1, files: {}, behind: true };
    unsent.n1 = 2;
    fresh.add("n1");
    setNewWalks([{ id: "n1" } as never]);
    newWalks.send.mockResolvedValueOnce(false);
    await offline.look(true);
    expect(env.send).not.toHaveBeenCalled();
    expect(kept.refresh).not.toHaveBeenCalled();
  });

  it("tries work that keeps failing less and less often", async () => {
    const { walks, unsent, env } = setUp();
    walks.w1 = { openedAt: 1, files: {} };
    unsent.w1 = 1;
    env.send.mockImplementation(async () => 1);
    await wait(30 * 60_000);
    expect(env.send.mock.calls.length).toBeLessThan(12);
    expect(env.send.mock.calls.length).toBeGreaterThan(4);
  });

  it("draws a walk again that was shown from this computer, once its work is sent", async () => {
    const { walks, unsent, env, offline } = setUp();
    const drawn: string[] = [];
    const remove = addWalkthroughEventListener("walkthrough.content.reload", (event) => void drawn.push(event.detail.walkthroughId));
    walks.w1 = { openedAt: 1, files: {} };
    unsent.w1 = 1;
    env.send.mockImplementationOnce(async () => 1);
    worker.dispatchEvent(new MessageEvent("message", { data: { type: "walkthru:kept-shown", walkthroughId: "w1" } }));
    await offline.look(true);
    expect(drawn).toEqual([]);
    await offline.look(true);
    expect(drawn).toEqual(["w1"]);
    remove();
  });

  it("drops a walk only when the server says twice that it is gone", async () => {
    const { walks, kept } = setUp();
    walks.w1 = { openedAt: 1, files: {} };
    kept.isGone.mockResolvedValueOnce(false);
    const gone = () => worker.dispatchEvent(new MessageEvent("message", { data: { type: "walkthru:gone", walkthroughId: "w1" } }));
    gone();
    await wait(21_000);
    expect(kept.drop).not.toHaveBeenCalled();
    gone();
    await wait(21_000);
    expect(kept.drop).toHaveBeenCalledWith("w1");
  });

  it("in a browser keeps only the walks made available offline (KAL-1001)", async () => {
    const { offline, env, kept, walks } = setUp(false);
    offline.show("w1");
    await wait(10_000);
    expect(kept.opened).not.toHaveBeenCalled();
    expect(await desktopHooks.copies!.keep("w1")).toBe(true);
    expect(kept.pin).toHaveBeenCalledWith("w1");
    expect(env.comments).toHaveBeenCalledWith("w1");
    expect(walks.w1).toMatchObject({ pinned: true });
    expect(walks.w1.behind).toBeUndefined();
  });

  it("does not call a walk available when some of it didn't come, and drops the part that did", async () => {
    const { kept, state, walks } = setUp(false);
    state.answers = false;
    expect(await desktopHooks.copies!.keep("w1")).toBe(false);
    expect(kept.pin).not.toHaveBeenCalled();
    expect(walks.w1).toBeUndefined();
  });

  it("keeps a copy that holds unsent work when asked to remove it", async () => {
    const { kept, unsent, walks } = setUp(false);
    walks.w1 = { openedAt: 1, files: {}, pinned: true };
    unsent.w1 = 1;
    expect(await desktopHooks.copies!.remove("w1")).toBe(false);
    expect(kept.drop).not.toHaveBeenCalled();
    unsent.w1 = 0;
    expect(await desktopHooks.copies!.remove("w1")).toBe(true);
    expect(kept.drop).toHaveBeenCalledWith("w1");
  });

  it("lists the copies kept on purpose, newest first, with their size and whether work waits (KAL-1088)", async () => {
    const { unsent, walks } = setUp();
    walks.w1 = { openedAt: 1, files: { a: 10, b: 5 }, pinned: true };
    walks.w2 = { openedAt: 2, files: {}, pinned: true };
    walks.w3 = { openedAt: 3, files: { c: 1 } };
    unsent.w2 = 1;
    expect(await desktopHooks.copies!.list()).toEqual([
      { id: "w2", name: "Walk w2", bytes: 0, waiting: true },
      { id: "w1", name: "Walk w1", bytes: 15, waiting: false },
    ]);
  });
});
