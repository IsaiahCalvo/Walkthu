import { describe, expect, it } from "vitest";
import { ENGINE_COUNT_HOLD_MS, counterStroke, engineCounterNumber, nextCounterNumber } from "./counterMark";
import type { MarkStroke } from "./marks";

const label = (value: string, deleted_at: string | null = null) => ({
  deleted_at,
  stroke: { points: [], color: "#000", widthPx: 2, text: { kind: "text", value, fontSizePx: 21 } } as unknown as MarkStroke,
});
const page = { floorId: "f", pageIndex: 1 };

describe("Counter numbers", () => {
  it("numbers one past the highest live counter mark, from 1", () => {
    expect(nextCounterNumber([])).toBe(1);
    expect(nextCounterNumber([label("#2"), label("#7", "gone"), label("Note #9"), label("#3")])).toBe(4);
  });

  it("builds a text box for the number round the tap, kept on the page", () => {
    const stroke = counterStroke(12, { xPct: 0.99, yPct: 0.5 }, 400, 300);
    expect(stroke.text).toMatchObject({ kind: "text", value: "#12" });
    expect(stroke.points).toHaveLength(5);
    expect(Math.max(...stroke.points.map((p) => p.xPct))).toBeLessThanOrEqual(1);
    expect(stroke.geometry).toEqual({ type: "centerline", segments: [stroke.points] });
  });
});

describe("Counter on the engine plan", () => {
  it("never repeats a number handed to the page before native reads it back", () => {
    const first = engineCounterNumber(page, [label("#1")], [], 0);
    expect(first.n).toBe(2);
    const second = engineCounterNumber(page, [label("#1")], first.held, 10);
    expect(second.n).toBe(3);
    // Another page counts on its own.
    expect(engineCounterNumber({ floorId: "f", pageIndex: 0 }, [], second.held, 20).n).toBe(1);
  });

  it("lets a number go once it reads back, or once it has been out too long", () => {
    const held = engineCounterNumber(page, [], [], 0).held;
    // #1 read back, then Undo took it off: the next is 1 again.
    const readBack = engineCounterNumber(page, [label("#1")], held, 10);
    expect(readBack.n).toBe(2);
    expect(engineCounterNumber(page, [], readBack.held.filter((h) => h.n !== 2), 20).n).toBe(1);
    // A save that never read back stops holding its number.
    expect(engineCounterNumber(page, [], held, ENGINE_COUNT_HOLD_MS + 1).n).toBe(1);
  });
});
