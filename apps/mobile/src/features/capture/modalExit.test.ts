import { describe, expect, it, vi } from "vitest";
import { afterExit, MODAL_CLOSING_LIMIT_MS, watchModalExit } from "./modalExit";

function fakeTimers() {
  const pending = new Map<number, () => void>();
  let next = 1;
  return {
    pending,
    timers: {
      set: (run: () => void) => { const id = next++; pending.set(id, run); return id; },
      clear: (id: unknown) => { pending.delete(id as number); },
    },
    flush() { const runs = [...pending.values()]; pending.clear(); runs.forEach(run => run()); },
  };
}

describe("watchModalExit", () => {
  it("waits for iOS's onDismiss and reports once", () => {
    const clock = fakeTimers();
    const done = vi.fn();
    const watch = watchModalExit(done, { ios: true, timers: clock.timers });
    expect(done).not.toHaveBeenCalled();
    watch.dismissed();
    watch.dismissed();
    clock.flush();
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("falls back on a timer when iOS never reports onDismiss", () => {
    const clock = fakeTimers();
    const done = vi.fn();
    watchModalExit(done, { ios: true, timers: clock.timers });
    clock.flush();
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("reports on the next tick off iOS, and never after a cancel", () => {
    const clock = fakeTimers();
    const done = vi.fn();
    watchModalExit(done, { ios: false, timers: clock.timers });
    clock.flush();
    expect(done).toHaveBeenCalledTimes(1);
    const late = vi.fn();
    const watch = watchModalExit(late, { ios: true, timers: clock.timers });
    watch.cancel();
    watch.dismissed();
    clock.flush();
    expect(late).not.toHaveBeenCalled();
  });
});

describe("afterExit", () => {
  it("says a menu is still leaving until its exit is reported, so a new one waits", () => {
    let clock = 0;
    const queue = afterExit(() => clock);
    expect(queue.waiting()).toBe(false);
    const upload = vi.fn();
    queue.hold(upload);
    expect(queue.waiting()).toBe(true);
    queue.run();
    expect(upload).toHaveBeenCalledTimes(1);
    expect(queue.waiting()).toBe(false);
    // A plain close (no row action) also waits for the Modal to go.
    queue.closing();
    expect(queue.waiting()).toBe(true);
    queue.run();
    expect(queue.waiting()).toBe(false);
    // An exit that is never reported stops blocking after the limit.
    queue.closing();
    clock += MODAL_CLOSING_LIMIT_MS;
    expect(queue.waiting()).toBe(false);
  });

  it("runs the newest held action once the Modal is gone", () => {
    const queue = afterExit();
    const older = vi.fn();
    const newer = vi.fn();
    queue.hold(older);
    queue.hold(newer);
    queue.run();
    queue.run();
    expect(older).not.toHaveBeenCalled();
    expect(newer).toHaveBeenCalledTimes(1);
  });

  it("drops a held action when the menu opens again", () => {
    const queue = afterExit();
    const action = vi.fn();
    queue.hold(action);
    queue.drop();
    queue.run();
    expect(action).not.toHaveBeenCalled();
  });
});
