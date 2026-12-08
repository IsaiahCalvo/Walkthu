import { describe, expect, it } from "vitest";
import { noteUnfinishedTake, onUnfinishedTakes, unfinishedTakesMessage } from "./unfinishedTakes";

describe("unfinished take notice (#939)", () => {
  it("keeps takes found before anything listens, then reports them once", () => {
    noteUnfinishedTake();
    noteUnfinishedTake();
    const seen: number[] = [];
    const stop = onUnfinishedTakes((count) => seen.push(count));
    expect(seen).toEqual([2]);
    noteUnfinishedTake();
    expect(seen).toEqual([2, 1]);
    stop();
    noteUnfinishedTake();
    expect(seen).toEqual([2, 1]);
    const later: number[] = [];
    onUnfinishedTakes((count) => later.push(count))();
    expect(later).toEqual([1]);
  });

  it("says plainly that the sound was not saved", () => {
    expect(unfinishedTakesMessage(1)).toBe(
      "A recording stopped when Walkthru closed before you pressed Stop. Its sound could not be saved, so it was not uploaded.",
    );
    expect(unfinishedTakesMessage(3)).toMatch(/^3 recordings stopped/);
  });
});
