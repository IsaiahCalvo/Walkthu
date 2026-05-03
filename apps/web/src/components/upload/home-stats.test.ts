import { describe, expect, it } from "vitest";
import {
  applyWalkthroughStatDeltas,
  applyWalkthroughStatEvent,
  type WalkthroughStats,
} from "./home-stats";

const base: WalkthroughStats = {
  floors: 1,
  nodes: 2,
  notes: 3,
  photos: 4,
  audioMs: 5000,
  fileFormat: "pdf",
};

describe("applyWalkthroughStatEvent", () => {
  it("increments notes immediately", () => {
    expect(applyWalkthroughStatEvent(base, { notesDelta: 1 })).toEqual({
      ...base,
      notes: 4,
    });
  });

  it("increments photos immediately from upload start", () => {
    expect(applyWalkthroughStatEvent(base, { photosDelta: 1 })).toEqual({
      ...base,
      photos: 5,
    });
  });

  it("increments nodes immediately from canvas placement", () => {
    expect(applyWalkthroughStatEvent(base, { nodesDelta: 1 })).toEqual({
      ...base,
      nodes: 3,
    });
  });

  it("adds audio duration without changing other stats", () => {
    expect(applyWalkthroughStatEvent(base, { audioMsDelta: 2500 })).toEqual({
      ...base,
      audioMs: 7500,
    });
  });

  it("does not allow counts to go below zero", () => {
    expect(applyWalkthroughStatEvent(base, { notesDelta: -10, photosDelta: -10 })).toEqual({
      ...base,
      notes: 0,
      photos: 0,
    });
  });

  it("applies stored deltas when returning to the home tab", () => {
    expect(applyWalkthroughStatDeltas(base, { nodesDelta: 2, photosDelta: 1 })).toEqual({
      ...base,
      nodes: 4,
      photos: 5,
    });
  });
});
