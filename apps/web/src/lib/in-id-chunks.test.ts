import { expect, it, vi } from "vitest";
import { inIdChunks } from "./in-id-chunks";

const ids = Array.from({ length: 250 }, (_, n) => `id-${n}`);

it("sends a long list in parts and brings the rows back together", async () => {
  const run = vi.fn(async (some: string[]) => ({ data: some.map((id) => ({ id })), error: null }));
  const { data, error } = await inIdChunks<{ id: string }>([...ids, "id-0"], run);
  expect(run.mock.calls.map(([some]) => some.length)).toEqual([100, 100, 50]);
  expect(data?.map(({ id }) => id)).toEqual(ids);
  expect(error).toBeNull();
});

it("stops at the first failure, and asks nothing for no ids", async () => {
  const run = vi.fn(async () => ({ data: null, error: { message: "no" } }));
  expect(await inIdChunks(ids, run)).toEqual({ data: null, error: { message: "no" } });
  expect(run).toHaveBeenCalledTimes(1);
  expect(await inIdChunks([], run)).toEqual({ data: [], error: null });
  expect(run).toHaveBeenCalledTimes(1);
});
