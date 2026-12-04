import { expect, it, vi } from "vitest";
import { createMarkWriteQueue } from "./markWriteQueue";

it("persists rapid overlapping edits in order", async () => {
  const enqueue = createMarkWriteQueue();
  const firstStarted = Promise.withResolvers<void>();
  const firstCommit = Promise.withResolvers<void>();
  const persisted: string[] = [];
  const save = vi.fn(async (edit: string) => {
    if (edit === "first stroke") {
      firstStarted.resolve();
      await firstCommit.promise;
    }
    persisted.push(edit);
  });

  const first = enqueue(() => save("first stroke"));
  await firstStarted.promise;
  const second = enqueue(() => save("second stroke"));

  expect(save.mock.calls).toEqual([["first stroke"]]);
  firstCommit.resolve();
  await Promise.all([first, second]);
  expect(persisted).toEqual(["first stroke", "second stroke"]);
});

it("continues to the next edit when an earlier write fails", async () => {
  const enqueue = createMarkWriteQueue();
  const first = enqueue(async () => { throw new Error("SQLite write failed"); });
  const second = vi.fn(async () => undefined);
  const pending = enqueue(second);

  await expect(first).rejects.toThrow("SQLite write failed");
  await pending;
  expect(second).toHaveBeenCalledOnce();
});
