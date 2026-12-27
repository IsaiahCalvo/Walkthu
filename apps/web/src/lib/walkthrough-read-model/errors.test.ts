import { afterEach, describe, expect, it, vi } from "vitest";
import { readOnceSignedIn } from "./errors";

describe("readOnceSignedIn (KAL-1018)", () => {
  afterEach(() => vi.useRealTimers());

  it("reads again a second later when the session is still too new", async () => {
    vi.useFakeTimers();
    const read = vi.fn()
      .mockResolvedValueOnce({ data: null, error: { code: "PGRST303" } })
      .mockResolvedValueOnce({ data: ["walk"], error: null });
    const answer = readOnceSignedIn<{ data: string[] | null; error: { code?: string } | null }>(read);
    await vi.advanceTimersByTimeAsync(1000);
    expect((await answer).data).toEqual(["walk"]);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("leaves every other failure alone, so a busy database isn't asked twice", async () => {
    const read = vi.fn().mockResolvedValue({ data: null, error: { code: "57014" } });
    await expect(readOnceSignedIn(read)).resolves.toEqual({ data: null, error: { code: "57014" } });
    expect(read).toHaveBeenCalledTimes(1);
  });
});
