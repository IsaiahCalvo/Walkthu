// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pageStays } from "./page-leaving";

describe("pageStays", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    window.dispatchEvent(new Event("pageshow"));
    vi.useRealTimers();
  });
  const settled = async () => {
    let done = false;
    void pageStays().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(0);
    return { now: done, after: async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); return done; } };
  };

  it("does not wait on a page that nobody leaves", async () => {
    expect((await settled()).now).toBe(true);
  });

  it("holds while the page is asked to go, and goes on when the person stayed", async () => {
    window.dispatchEvent(new Event("beforeunload"));
    const wait = await settled();
    expect(wait.now).toBe(false);
    expect(await wait.after(7000)).toBe(false);
    expect(await wait.after(1500)).toBe(true);
  });

  it("does not wait on a page that came back", async () => {
    window.dispatchEvent(new Event("pagehide"));
    window.dispatchEvent(new Event("pageshow"));
    expect((await settled()).now).toBe(true);
  });
});
