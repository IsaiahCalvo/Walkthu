import { describe, expect, it } from "vitest";
import {
  MAX_STACK_ORDER,
  normalizeAnnotationStroke,
  restackedOrder,
  sortByStackOrder,
} from "./annotation-mutation";

const line = {
  points: [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.2, yPct: 0.2 }],
  color: "#ff0000",
  opacity: 1,
  widthPx: 2,
};
const mark = (id: string, stackOrder?: number) => ({ id, stroke: { stackOrder } });

describe("stack order", () => {
  it("keeps a valid stack order, 0 too, since the database keeps the old one when none is sent", () => {
    const kept = normalizeAnnotationStroke({ ...line, stackOrder: -3.5 });
    expect(kept.ok && kept.value.stackOrder).toBe(-3.5);
    const zero = normalizeAnnotationStroke({ ...line, stackOrder: 0 });
    expect(zero.ok && zero.value.stackOrder).toBe(0);
    expect(normalizeAnnotationStroke({ ...line, stackOrder: "1" }).ok).toBe(false);
    expect(normalizeAnnotationStroke({ ...line, stackOrder: MAX_STACK_ORDER + 1 }).ok).toBe(false);
  });

  it("sorts bottom first and keeps ties in their saved order", () => {
    const marks = [mark("a"), mark("b", 2), mark("c", -1), mark("d")];
    expect(sortByStackOrder(marks).map((m) => m.id)).toEqual(["c", "a", "d", "b"]);
    const plain = [mark("a"), mark("b")];
    expect(sortByStackOrder(plain)).toBe(plain);
  });

  it("puts a mark above or below every other mark on the page", () => {
    const marks = [mark("a"), mark("b", 2), mark("c", -1)];
    expect(restackedOrder(marks, "a", "front")).toBe(3);
    expect(restackedOrder(marks, "a", "back")).toBe(-2);
    expect(restackedOrder(marks, "b", "front")).toBe(1);
    expect(restackedOrder([mark("a")], "a", "front")).toBeNull();
  });
});
