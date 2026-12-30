import { describe, expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { erasedChanges } from "./erase-session";

const mark = (over: Partial<AnnotationRecord> = {}): AnnotationRecord => ({
  id: "mark", walkthrough_id: "w", floor_id: "f", pageIndex: 0, kind: "pen", revision: 1, updated_at: "t",
  stroke: { points: [{ xPct: 0.1, yPct: 0.2 }], color: "#f00", opacity: 1, widthPx: 2 },
  ...over,
});
const started = (record: AnnotationRecord) => new Map([[record.id, record]]);

describe("erasedChanges", () => {
  it("still erases a mark whose own save landed during the swipe", () => {
    const now = mark({
      revision: 2,
      stroke: { widthPx: 2, opacity: 1, color: "#f00", points: [{ yPct: 0.2, xPct: 0.1 }] },
    });
    expect(erasedChanges([["mark", null]], started(mark()), [now])).toEqual([{ annotation: now, stroke: null }]);
  });

  it("still erases a new mark that got its real id during the swipe", () => {
    const temp = mark({ id: "optimistic-1", revision: undefined });
    expect(erasedChanges([["optimistic-1", null]], started(temp), [mark()])).toEqual([{ annotation: temp, stroke: null }]);
  });

  it("still erases it when the last move already saw the real id", () => {
    const temp = mark({ id: "optimistic-mark", revision: undefined });
    expect(erasedChanges([["mark", null]], started(temp), [mark()])).toEqual([{ annotation: mark(), stroke: null }]);
  });

  it("still erases it when its first save leaves out the usual line style", () => {
    const temp = mark({ id: "optimistic-mark", revision: undefined, updated_at: "drawn", stroke: { ...mark().stroke, lineStyle: "solid" } });
    expect(erasedChanges([["mark", null]], started(temp), [mark()])).toEqual([{ annotation: mark(), stroke: null }]);
    const moved = mark({ revision: 2, stroke: { ...mark().stroke, points: [{ xPct: 0.9, yPct: 0.2 }] } });
    expect(erasedChanges([["mark", null]], started(temp), [moved])).toEqual([]);
  });

  it("leaves a mark somebody else changed, locked or deleted", () => {
    const moved = mark({ revision: 2, stroke: { ...mark().stroke, points: [{ xPct: 0.9, yPct: 0.2 }] } });
    const locked = mark({ stroke: { ...mark().stroke, locked: true } });
    for (const now of [[moved], [locked], []]) {
      expect(erasedChanges([["mark", null]], started(mark()), now)).toEqual([]);
    }
  });
});
