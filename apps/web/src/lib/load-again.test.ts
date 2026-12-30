import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadAgain } from "./load-again";

const gone = () => new TypeError("Failed to fetch dynamically imported module: https://walk.test/assets/viewer-AB12.js");

describe("loadAgain (KAL-1054)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { onLine: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("asks again until the file is there", async () => {
    const load = vi.fn().mockRejectedValueOnce(gone()).mockRejectedValueOnce(gone()).mockResolvedValue("part");
    const part = loadAgain(load);
    await vi.advanceTimersByTimeAsync(3000);
    await expect(part).resolves.toBe("part");
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("gives up after ten seconds", async () => {
    const load = vi.fn().mockRejectedValue(gone());
    const part = expect(loadAgain(load)).rejects.toThrow("Failed to fetch");
    await vi.advanceTimersByTimeAsync(10_000);
    await part;
    expect(load).toHaveBeenCalledTimes(5);
  });

  it("fails at once with no internet, or when the part itself is broken", async () => {
    const broken = vi.fn().mockRejectedValue(new Error("x is not a function"));
    await expect(loadAgain(broken)).rejects.toThrow("x is not");
    vi.stubGlobal("navigator", { onLine: false });
    const load = vi.fn().mockRejectedValue(gone());
    await expect(loadAgain(load)).rejects.toThrow("Failed to fetch");
    expect(broken).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
