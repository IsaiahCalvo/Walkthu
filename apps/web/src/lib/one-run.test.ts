import { expect, it, vi } from "vitest";
import { addCounts, oneRunAtATime } from "./one-run";

it("goes once more when asked while one is out, and only then", async () => {
  const send = vi.fn().mockResolvedValueOnce(0).mockResolvedValue(2);
  const once = oneRunAtATime(addCounts);
  const first = once("w", send);
  const second = once("w", send);
  void once("w", send);
  expect(second).toBe(first);
  expect(await first).toBe(2);
  expect(send).toHaveBeenCalledTimes(2);
  expect(await once("w", send)).toBe(2);
  expect(send).toHaveBeenCalledTimes(3);
});

it("is free again after a send that throws", async () => {
  const once = oneRunAtATime(addCounts);
  await expect(once("w", async () => { throw new Error("no"); })).rejects.toThrow("no");
  expect(await once("w", async () => 1)).toBe(1);
});
