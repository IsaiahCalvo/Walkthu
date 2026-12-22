import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  KEEP_AFTER_MS,
  LEAVE_AFTER_MS,
  LIST_EVERY_MS,
  WALK_EVERY_MS,
  createOfflineKeeper,
  walkOnPage,
} from "./shellOfflineKeeper";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const walk = (id: string) => `/walkthroughs/${id}`;

function setup() {
  const state = { mayRun: true, ok: true };
  const saveList = vi.fn(async () => undefined);
  const saveWalk = vi.fn(async (_id: string) => state.ok);
  const keeper = createOfflineKeeper({ saveList, saveWalk, mayRun: () => state.mayRun });
  const wait = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    await keeper.settled();
  };
  return { state, saveList, saveWalk, keeper, wait };
}

describe("walks opened on the web screens are kept on the phone", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("reads the walk from the page's address", () => {
    expect(walkOnPage(`${walk(A)}?floor=2#x`)).toBe(A);
    expect(walkOnPage(`${walk(A)}/report`)).toBe(A);
    expect(walkOnPage("/walkthroughs/new")).toBeNull();
    expect(walkOnPage("/")).toBeNull();
  });

  it("saves the list and the open walk once the page has had time to load", async () => {
    const { keeper, saveList, saveWalk, wait } = setup();
    keeper.pathChanged(walk(A));
    await wait(KEEP_AFTER_MS);
    expect(saveWalk).not.toHaveBeenCalled();
    keeper.pageReady();
    await wait(KEEP_AFTER_MS - 1);
    expect(saveList).not.toHaveBeenCalled();
    await wait(1);
    expect(saveList).toHaveBeenCalledTimes(1);
    expect(saveWalk.mock.calls).toEqual([[A]]);
  });

  it("does not save a walk that was only passed through", async () => {
    const { keeper, saveWalk, wait } = setup();
    keeper.pageReady();
    keeper.pathChanged(walk(A));
    await wait(1_000);
    keeper.pathChanged(walk(B));
    await wait(KEEP_AFTER_MS);
    expect(saveWalk.mock.calls).toEqual([[B]]);
  });

  it("saves again on leaving the walk or the app, but not right after a save", async () => {
    const { keeper, saveWalk, wait } = setup();
    keeper.pageReady();
    keeper.pathChanged(walk(A));
    await wait(KEEP_AFTER_MS);
    keeper.appStateChanged("background");
    await wait(0);
    expect(saveWalk).toHaveBeenCalledTimes(1);
    await wait(LEAVE_AFTER_MS);
    keeper.appStateChanged("background");
    await wait(0);
    expect(saveWalk).toHaveBeenCalledTimes(2);
    await wait(LEAVE_AFTER_MS);
    keeper.pathChanged("/");
    await wait(0);
    expect(saveWalk).toHaveBeenCalledTimes(3);
  });

  it("reads the database at most once in ten minutes for a walk opened again and for the list", async () => {
    const { keeper, saveList, saveWalk, wait } = setup();
    keeper.pageReady();
    keeper.pathChanged(walk(A));
    await wait(KEEP_AFTER_MS);
    keeper.pathChanged("/");
    keeper.pathChanged(walk(A));
    await wait(KEEP_AFTER_MS);
    expect(saveWalk).toHaveBeenCalledTimes(1);
    expect(saveList).toHaveBeenCalledTimes(1);
    await wait(Math.max(WALK_EVERY_MS, LIST_EVERY_MS));
    keeper.appStateChanged("active");
    await wait(KEEP_AFTER_MS);
    expect(saveWalk).toHaveBeenCalledTimes(2);
    expect(saveList).toHaveBeenCalledTimes(2);
  });

  it("tries again after a save that failed or had to wait for the session", async () => {
    const { keeper, saveList, saveWalk, state, wait } = setup();
    state.mayRun = false;
    keeper.pageReady();
    keeper.pathChanged(walk(A));
    await wait(KEEP_AFTER_MS);
    expect(saveWalk).not.toHaveBeenCalled();
    expect(saveList).not.toHaveBeenCalled();
    state.mayRun = true;
    state.ok = false;
    keeper.appStateChanged("active");
    await wait(KEEP_AFTER_MS);
    state.ok = true;
    keeper.appStateChanged("active");
    await wait(KEEP_AFTER_MS);
    expect(saveWalk).toHaveBeenCalledTimes(2);
    expect(saveList).toHaveBeenCalledTimes(1);
  });

  it("starts nothing more once the screen is gone", async () => {
    const { keeper, saveList, wait } = setup();
    keeper.pageReady();
    keeper.dispose();
    await wait(KEEP_AFTER_MS);
    expect(saveList).not.toHaveBeenCalled();
  });
});
