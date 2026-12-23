import { describe, expect, it } from "vitest";
import { restackSelection, sortByStackOrder } from "./annotation-mutation";

const mark = (id: string, stackOrder?: number) => ({ id, stroke: { stackOrder } });
const apply = (
  marks: ReturnType<typeof mark>[],
  changes: Array<{ id: string; stackOrder: number }>,
) =>
  sortByStackOrder(
    marks.map((m) => {
      const change = changes.find((c) => c.id === m.id);
      return change ? mark(m.id, change.stackOrder) : m;
    }),
  ).map((m) => m.id);

describe("restackSelection (Survey's draw-order moves for a pick)", () => {
  const marks = [mark("a", 1), mark("b", 2), mark("c", 3), mark("d", 4)];

  it("brings a mark forward one step past its neighbour", () => {
    expect(apply(marks, restackSelection(marks, new Set(["b"]), "forward"))).toEqual(["a", "c", "b", "d"]);
  });

  it("sends a mark backward one step", () => {
    expect(apply(marks, restackSelection(marks, new Set(["c"]), "backward"))).toEqual(["a", "c", "b", "d"]);
  });

  it("brings a whole pick to the front and keeps its own order", () => {
    expect(apply(marks, restackSelection(marks, new Set(["a", "c"]), "front"))).toEqual(["b", "d", "a", "c"]);
  });

  it("sends a whole pick to the back", () => {
    expect(apply(marks, restackSelection(marks, new Set(["b", "d"]), "back"))).toEqual(["b", "d", "a", "c"]);
  });

  it("numbers the page afresh when every mark shares one order", () => {
    const flat = [mark("a"), mark("b"), mark("c")];
    expect(apply(flat, restackSelection(flat, new Set(["a"]), "forward"))).toEqual(["b", "a", "c"]);
  });

  it("steps one mark past the next one it overlaps, and stays put when none is there", () => {
    const over = (a: { id: string }, b: { id: string }) => a.id + b.id === "ad" || a.id + b.id === "da";
    expect(apply(marks, restackSelection(marks, new Set(["a"]), "forward", over))).toEqual(["b", "c", "d", "a"]);
    expect(apply(marks, restackSelection(marks, new Set(["d"]), "backward", over))).toEqual(["d", "a", "b", "c"]);
    expect(restackSelection(marks, new Set(["b"]), "forward", over)).toEqual([]);
  });

  it("changes nothing when the mark is already on top", () => {
    expect(restackSelection(marks, new Set(["d"]), "forward")).toEqual([]);
  });
});
