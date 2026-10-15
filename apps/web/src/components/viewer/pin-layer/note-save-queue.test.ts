import { describe, expect, it, vi } from "vitest";
import { enqueueNoteSave, hasPendingNoteSave } from "./note-save-queue";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => { resolve = complete; });
  return { promise, resolve };
}

describe("enqueueNoteSave", () => {
  it("serializes saves across callers for the same document and returns their results", async () => {
    const first = deferred<string>();
    const saveFirst = vi.fn(() => first.promise);
    const saveSecond = vi.fn(async () => "new bytes saved");
    const older = enqueueNoteSave("queue-order", saveFirst);
    const newer = enqueueNoteSave("queue-order", saveSecond);
    await Promise.resolve();

    expect(saveFirst).toHaveBeenCalledOnce();
    expect(saveSecond).not.toHaveBeenCalled();
    expect(hasPendingNoteSave("queue-order")).toBe(true);
    first.resolve("old bytes saved");
    await expect(older).resolves.toBe("old bytes saved");
    await expect(newer).resolves.toBe("new bytes saved");
    expect(hasPendingNoteSave("queue-order")).toBe(false);
  });

  it("reports a rejected save without blocking the following save", async () => {
    const failure = new Error("Authentication expired");
    const rejected = enqueueNoteSave("queue-failure", async () => { throw failure; });
    const continued = enqueueNoteSave("queue-failure", async () => ({ ok: true }));

    await expect(rejected).rejects.toBe(failure);
    await expect(continued).resolves.toEqual({ ok: true });
  });

  it("allows independent documents to save while another document is waiting", async () => {
    const blocked = deferred<void>();
    const old = enqueueNoteSave("queue-blocked", () => blocked.promise);
    const independent = enqueueNoteSave("queue-independent", async () => "done");

    await expect(independent).resolves.toBe("done");
    blocked.resolve();
    await old;
  });
});
