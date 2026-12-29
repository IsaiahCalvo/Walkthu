import { expect, it } from "vitest";
import { missedMove } from "./lift-move";

it("tells a lift as a move only when a drag lifts past its last move", () => {
  expect(missedMove({ x: 10, y: 10, moved: true }, { clientX: 40, clientY: 10 })).toBe(true);
  expect(missedMove({ x: 40, y: 10, moved: true }, { clientX: 40, clientY: 10 })).toBe(false);
  // A tap: a finger that slips a little is not a drag.
  expect(missedMove({ x: 10, y: 10, moved: false }, { clientX: 14, clientY: 12 })).toBe(false);
  expect(missedMove(undefined, { clientX: 40, clientY: 10 })).toBe(false);
});
