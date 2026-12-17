import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({
  AccessibilityInfo: {}, Easing: { bezier: () => ({}) }, LayoutAnimation: { Types: {}, Properties: {} },
}));
import { TOAST_MAX, createToastStore, toastDuration } from "./toastStore";

function fakeClock() {
  let now = 0;
  const timers: Array<{ at: number; run: () => void; id: number; done: boolean }> = [];
  let ids = 0;
  return {
    clock: {
      setTimeout: (run: () => void, ms: number) => {
        const timer = { at: now + ms, run, id: ++ids, done: false };
        timers.push(timer);
        return timer.id as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimeout: (id: ReturnType<typeof setTimeout>) => {
        const timer = timers.find((entry) => entry.id === (id as unknown as number));
        if (timer) timer.done = true;
      },
    },
    advance(ms: number) {
      now += ms;
      for (const timer of timers) if (!timer.done && timer.at <= now) { timer.done = true; timer.run(); }
    },
  };
}

describe("the in-app toast (SH-05)", () => {
  it("stays 3s for news, 9s for trouble or with an action, and keeps a 0 or Infinity toast", () => {
    expect(toastDuration({})).toBe(3000);
    expect(toastDuration({ type: "success" })).toBe(3000);
    expect(toastDuration({ type: "warn" })).toBe(9000);
    expect(toastDuration({ type: "error" })).toBe(9000);
    expect(toastDuration({ action: { label: "Undo", onPress: () => undefined } })).toBe(9000);
    expect(toastDuration({ duration: 0 })).toBe(Infinity);
    expect(toastDuration({ duration: 5000 })).toBe(5000);
  });

  it("leaves by itself on time, then the host removes it after its exit", () => {
    const time = fakeClock();
    const store = createToastStore(time.clock);
    const id = store.show("Saved");
    time.advance(2999);
    expect(store.getSnapshot()[0]!.leaving).toBe(false);
    time.advance(1);
    expect(store.getSnapshot()[0]!.leaving).toBe(true);
    store.remove(id);
    expect(store.getSnapshot()).toEqual([]);
  });

  it("stacks at most three and runs an action once", () => {
    const time = fakeClock();
    const store = createToastStore(time.clock);
    const undo = vi.fn();
    const first = store.show({ message: "One", action: { label: "Undo", onPress: undo } });
    store.show("Two");
    store.show("Three");
    store.show("Four");
    const staying = store.getSnapshot().filter((item) => !item.leaving);
    expect(staying.map((item) => item.message)).toEqual(["Two", "Three", "Four"]);
    expect(staying.length).toBe(TOAST_MAX);
    store.runAction(first);
    expect(undo).not.toHaveBeenCalled();
    const second = store.show({ message: "Five", action: { label: "Undo", onPress: undo } });
    store.runAction(second);
    store.runAction(second);
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it("tells its listeners and dismisses early", () => {
    const store = createToastStore(fakeClock().clock);
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    const id = store.show({ type: "error", message: "Couldn't open the page." });
    store.dismiss(id);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    store.remove(id);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
