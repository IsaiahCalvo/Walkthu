import { afterEach, expect, it, vi } from "vitest";
import { holdOpenWalk, openWalks } from "./open-walk-lock";

afterEach(() => vi.unstubAllGlobals());

it("names the walks open in any tab until they close", async () => {
  const held: { name: string }[] = [{ name: "walkthru-send:x" }];
  vi.stubGlobal("navigator", {
    locks: {
      request: async (name: string, _: unknown, run: () => Promise<void>) => {
        const lock = { name };
        held.push(lock);
        await run();
        held.splice(held.indexOf(lock), 1);
      },
      query: async () => ({ held: [...held] }),
    },
  });
  const close = holdOpenWalk("w1");
  expect([...(await openWalks())]).toEqual(["w1"]);
  close();
  await Promise.resolve();
  await Promise.resolve();
  expect([...(await openWalks())]).toEqual([]);
});

it("answers with none in a browser without locks", async () => {
  vi.stubGlobal("navigator", {});
  holdOpenWalk("w1")();
  expect((await openWalks()).size).toBe(0);
});
