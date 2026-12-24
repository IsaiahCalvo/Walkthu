// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/lazy-browser-supabase", () => ({
  lazyBrowserSupabase: () => Promise.resolve({ rpc }),
}));

import { markWalkthroughOpened, useWithRecentOpens } from "./walkthrough-opened";

const SERVER_TIME = "2026-12-24T07:00:00.000Z";
const rows = [{ id: "w1" }, { id: "w2", opened_at: "2026-12-01T00:00:00.000Z" }];

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: SERVER_TIME });
});

describe("Home's Last opened (KAL-998)", () => {
  it("shows an open at once, then the server's time", async () => {
    let answer = (_: { data: string }) => {};
    rpc.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = renderHook(() => useWithRecentOpens(rows, "at-once"));
    expect(result.current).toBe(rows);

    let marked = Promise.resolve();
    act(() => {
      marked = markWalkthroughOpened("at-once", "w1");
    });
    expect(Date.now() - Date.parse(result.current[0].opened_at ?? "")).toBeLessThan(60_000);
    expect(result.current[1]).toBe(rows[1]);

    await act(async () => {
      answer({ data: SERVER_TIME });
      await marked;
    });
    expect(result.current[0].opened_at).toBe(SERVER_TIME);
    expect(rpc).toHaveBeenCalledWith("mark_walkthrough_opened", { p_walkthrough_id: "w1" });
  });

  it("keeps a newer time the list already has", async () => {
    const newer = [{ id: "w1", opened_at: "2099-01-01T00:00:00.000Z" }];
    const { result } = renderHook(() => useWithRecentOpens(newer, "newer"));
    await act(() => markWalkthroughOpened("newer", "w1"));
    expect(result.current[0]).toBe(newer[0]);
  });

  it("never shows one person's opens to another", async () => {
    const { result } = renderHook(() => useWithRecentOpens(rows, "second-person"));
    await act(() => markWalkthroughOpened("first-person", "w1"));
    expect(result.current).toBe(rows);
  });

  it("keeps this device's time when the server can't be reached", async () => {
    rpc.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useWithRecentOpens(rows, "offline"));
    await act(() => markWalkthroughOpened("offline", "w1"));
    expect(result.current[0].opened_at).toBeTruthy();
  });
});
