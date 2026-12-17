import { describe, expect, it } from "vitest";
import { singleFlight } from "./singleFlight";

describe("one refresh at a time", () => {
  it("joins calls made during a run and runs once more after it, never twice at once", async () => {
    let running = 0;
    let most = 0;
    let runs = 0;
    const release: Array<() => void> = [];
    const refresh = singleFlight(async () => {
      running += 1;
      most = Math.max(most, running);
      runs += 1;
      await new Promise<void>((resolve) => release.push(resolve));
      running -= 1;
    });
    const first = refresh();
    // Mount, NetInfo and AppState all ask while the first run is going.
    const second = refresh();
    const third = refresh();
    expect(second).toBe(first);
    expect(third).toBe(first);
    release.shift()!();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(runs).toBe(2);
    release.shift()!();
    await first;
    expect(runs).toBe(2);
    expect(most).toBe(1);
    // Idle again: the next call starts a new run.
    const next = refresh();
    expect(next).not.toBe(first);
    release.shift()!();
    await next;
    expect(runs).toBe(3);
  });

  it("keeps going after a run that throws", async () => {
    let calls = 0;
    const refresh = singleFlight(async () => {
      calls += 1;
      throw new Error("offline");
    });
    await refresh();
    await refresh();
    expect(calls).toBe(2);
  });
});
