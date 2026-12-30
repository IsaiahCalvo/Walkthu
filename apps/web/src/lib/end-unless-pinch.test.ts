// @vitest-environment jsdom
import { fireEvent } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { endUnlessPinch } from "./end-unless-pinch";

const end = vi.fn();
beforeEach(() => end.mockReset());

/** jsdom's pointer events carry no pointer facts of their own. */
const send = (type: string, facts: { pointerType: string; pointerId: number; isPrimary: boolean }) => {
  const event = Object.assign(new Event(type, { bubbles: true }), facts) as unknown as PointerEvent;
  fireEvent(window, event);
  return event;
};
const first = { pointerType: "touch", pointerId: 1, isPrimary: true };
const second = { pointerType: "touch", pointerId: 2, isPrimary: false };

it("ends the typing at once for a mouse", () => {
  endUnlessPinch(send("pointerdown", { pointerType: "mouse", pointerId: 9, isPrimary: true }), end);
  expect(end).toHaveBeenCalledTimes(1);
});

it("ends it for one finger when that finger lifts", () => {
  endUnlessPinch(send("pointerdown", first), end);
  send("pointerup", { ...first, pointerId: 7 });
  expect(end).not.toHaveBeenCalled();
  send("pointerup", first);
  send("pointerup", first);
  expect(end).toHaveBeenCalledTimes(1);
});

it("keeps it open for two fingers", () => {
  endUnlessPinch(send("pointerdown", first), end);
  endUnlessPinch(send("pointerdown", second), end);
  send("pointerup", first);
  send("pointerup", second);
  expect(end).not.toHaveBeenCalled();
});

it("keeps a new text box open when the page engine calls the first finger off and the second press is heard twice", () => {
  endUnlessPinch(send("pointerdown", first), end);
  const press = send("pointerdown", second);
  endUnlessPinch(press, end);
  send("pointercancel", first);
  endUnlessPinch(press, end);
  send("pointercancel", second);
  send("pointerup", first);
  send("pointerup", second);
  expect(end).not.toHaveBeenCalled();
  // The next finger, alone, still ends it.
  endUnlessPinch(send("pointerdown", { ...first, pointerId: 3 }), end);
  send("pointerup", { ...first, pointerId: 3 });
  expect(end).toHaveBeenCalledTimes(1);
});

it("ends all that one press would end", () => {
  const other = vi.fn();
  const press = send("pointerdown", first);
  endUnlessPinch(press, end);
  endUnlessPinch(press, other);
  send("pointerup", first);
  expect(end).toHaveBeenCalledTimes(1);
  expect(other).toHaveBeenCalledTimes(1);
});
