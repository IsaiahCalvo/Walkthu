// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  consumeWalkthroughStatDeltas,
  readWalkthroughStatDeltas,
  recordWalkthroughStatDelta,
} from "./home-stats";

describe("stored Home stat changes", () => {
  beforeEach(() => window.localStorage.clear());

  it("adds only changes made after Home's list was read (Walkthu #347)", () => {
    recordWalkthroughStatDelta("w1", { nodesDelta: 1, photosDelta: 1 }, 1_000);
    recordWalkthroughStatDelta("w1", { nodesDelta: 1 }, 2_000);
    recordWalkthroughStatDelta("w1", { nodesDelta: 1 }, 3_000);

    expect(consumeWalkthroughStatDeltas(2_000)).toEqual({
      w1: { nodesDelta: 1, notesDelta: 0, photosDelta: 0, audioMsDelta: 0 },
    });
  });

  it("adds nothing when the server read came after every change", () => {
    recordWalkthroughStatDelta("w1", { nodesDelta: 13, photosDelta: 4 }, 1_000);
    expect(consumeWalkthroughStatDeltas(5_000)).toEqual({});
  });

  it("empties the store once taken", () => {
    recordWalkthroughStatDelta("w1", { photosDelta: 1 }, 1_000);
    window.localStorage.setItem("walkthrough.homeStatDeltas.v1", "{\"w1\":{\"nodesDelta\":9}}");
    consumeWalkthroughStatDeltas(0);
    expect(readWalkthroughStatDeltas()).toEqual({});
    expect(window.localStorage.getItem("walkthrough.homeStatDeltas.v1")).toBeNull();
  });
});
