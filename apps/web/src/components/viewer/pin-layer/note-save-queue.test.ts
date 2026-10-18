import { afterEach, expect, it, vi } from "vitest";
import {
  deferNoteSave,
  enqueueNoteSave,
  flushDeferredNoteSave,
  flushPageNoteSaves,
} from "./note-save-queue";
afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.useRealTimers();
});
it("flushes the latest pending note before copying without waiting for its debounce", async () => {
  vi.useFakeTimers();
  const key = "walkthrough:flush:node:node:notes",
    old = vi.fn(async () => {}),
    latest = vi.fn(async () => {});
  deferNoteSave(key, old, 750);
  deferNoteSave(key, latest, 750);
  expect(await flushPageNoteSaves("flush", ["node"])).toBe(true);
  expect(latest).toHaveBeenCalledTimes(1);
  expect(old).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(750);
  expect(latest).toHaveBeenCalledTimes(1);
});
it("keeps failed notes retryable and reports failure before any page copy", async () => {
  vi.useFakeTimers();
  const save = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined),
    key = "walkthrough:retry:node:node:notes";
  deferNoteSave(key, save, 750);
  expect(await flushPageNoteSaves("retry", ["node"])).toBe(false);
  expect(await flushPageNoteSaves("retry", ["node"])).toBe(true);
  expect(save).toHaveBeenCalledTimes(2);
});
it("does not flush notes from other pages or walkthroughs", async () => {
  vi.useFakeTimers();
  const selected = vi.fn(async () => {}),
    other = vi.fn(async () => {});
  deferNoteSave("walkthrough:scope:node:one:notes", selected, 750);
  deferNoteSave("walkthrough:scope:node:two:notes", other, 750);
  deferNoteSave("walkthrough:other:node:one:notes", other, 750);
  await flushPageNoteSaves("scope", ["one"]);
  expect(selected).toHaveBeenCalledTimes(1);
  expect(other).not.toHaveBeenCalled();
});
it("saves an editor's final change immediately when it closes", async () => {
  vi.useFakeTimers();
  const save = vi.fn(async () => {});
  deferNoteSave("close", save, 750);
  await flushDeferredNoteSave("close");
  expect(save).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(750);
  expect(save).toHaveBeenCalledTimes(1);
});
it("does not replay an old failure over a newer in-flight note", async () => {
  vi.useFakeTimers();
  const key = "walkthrough:newer:node:node:notes",
    old = vi.fn(async () => {
      throw new Error("offline");
    });
  await enqueueNoteSave(key, old);
  let release!: () => void;
  const latest = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const pending = enqueueNoteSave(key, latest);
  await Promise.resolve();
  await Promise.resolve();
  const flushed = flushPageNoteSaves("newer", ["node"]);
  await Promise.resolve();
  release();
  await pending;
  expect(await flushed).toBe(true);
  expect(old).toHaveBeenCalledTimes(1);
  expect(latest).toHaveBeenCalledTimes(1);
});
