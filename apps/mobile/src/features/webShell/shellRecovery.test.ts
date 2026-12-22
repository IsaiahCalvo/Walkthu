import { describe, expect, it } from "vitest";
import { createCrashGuard, retryWaitMs } from "./shellRecovery";

describe("web screens coming back by themselves", () => {
  it("waits longer between tries, up to half a minute", () => {
    expect([0, 1, 2, 3, 4, 99].map(retryWaitMs)).toEqual([4_000, 8_000, 15_000, 30_000, 30_000, 30_000]);
  });

  it("reloads after a crash, but stops on the third in a minute", () => {
    let now = 0;
    const guard = createCrashGuard(() => now);
    expect(guard.mayReload()).toBe(true);
    now = 1_000;
    expect(guard.mayReload()).toBe(true);
    now = 2_000;
    expect(guard.mayReload()).toBe(false);
    now = 70_000;
    expect(guard.mayReload()).toBe(true);
  });
});
