import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { historyCommandForCreate, joinCreateCommands, type AnnotationHistoryMutationCommand } from "./annotation-history-mutation";
import { saveBatches } from "./use-stroke-annotation-actions";

const WALK = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const line = (points: number) => {
  const all = Array.from({ length: points }, (_, i) => ({ xPct: i / points, yPct: 0.5 }));
  return { points: all, geometry: { type: "centerline", segments: [all] }, color: "#000000", opacity: 1, widthPx: 2 } as AnnotationStroke;
};
const mark = (n: number, points = 2) =>
  ({
    id: `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`,
    walkthrough_id: WALK, floor_id: null, pageIndex: 0, kind: "pen", stroke: line(points), revision: 1,
    updated_at: "2026-12-29T00:00:00.000Z",
  }) as unknown as AnnotationRecord;

describe("saves the server takes in one go", () => {
  it("50 short marks a save", () => {
    const marks = Array.from({ length: 120 }, (_, n) => ({ annotation: mark(n), stroke: null }));
    expect(saveBatches(marks).map((batch) => batch.length)).toEqual([50, 50, 20]);
  });

  it("deleting long marks leaves saves whose Undo the server takes too", () => {
    const marks = Array.from({ length: 6 }, (_, n) => ({ annotation: mark(n, 4_500), stroke: null }));
    for (const batch of saveBatches(marks)) {
      const points = batch.reduce((sum, { annotation }) => sum + annotation.stroke!.points.length, 0);
      expect(points).toBeLessThanOrEqual(20_000);
    }
    expect(saveBatches(marks).length).toBeGreaterThan(1);
  });

  it("wiping most of long marks counts what Undo puts back", () => {
    const marks = Array.from({ length: 6 }, (_, n) => ({ annotation: mark(n, 4_500), stroke: line(2) }));
    expect(saveBatches(marks).length).toBeGreaterThan(1);
  });

  it("pasted marks join into one Undo of up to 50", () => {
    let step = historyCommandForCreate(mark(0))!;
    const steps: AnnotationHistoryMutationCommand[] = [];
    for (let n = 1; n < 101; n += 1) {
      const next = historyCommandForCreate(mark(n))!;
      const joined = joinCreateCommands(step, next);
      if (!joined) steps.push(step);
      step = joined ?? next;
    }
    steps.push(step);
    expect(steps.map((command) => [command.undo.changes.length, command.redo.changes.length])).toEqual([[50, 50], [50, 50], [1, 1]]);
    expect(steps[0]!.undo.changes[49]!.operation).toMatchObject({ type: "delete", annotationId: mark(49).id });
  });
});
