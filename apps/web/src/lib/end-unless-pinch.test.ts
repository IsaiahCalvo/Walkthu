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

it("lets a tap on a button beside the pages land before the typing ends, for an iPhone gives no tap when the page changes under the finger (KAL-1018)", () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div data-testid="viewer-viewport"><p id="page"></p></div><button id="pan"></button>';
  const heard: string[] = [];
  end.mockImplementation(() => heard.push("end"));
  const pan = document.getElementById("pan")!;
  pan.addEventListener("click", () => heard.push("pan"));
  const sendTo = (target: Element, type: string, facts = first) => {
    const event = Object.assign(new Event(type, { bubbles: true }), facts) as unknown as PointerEvent;
    fireEvent(target, event);
    return event;
  };
  for (const pointerType of ["touch", "pen"]) {
    heard.length = 0;
    endUnlessPinch(sendTo(pan, "pointerdown", { ...first, pointerType }), end);
    sendTo(pan, "pointerup", { ...first, pointerType });
    expect(heard).toEqual([]);
    fireEvent.click(pan);
    vi.advanceTimersByTime(1000);
    expect(heard).toEqual(["end", "pan"]);
  }
  // Plain content sends no tap, a new press waits for nothing, and a scroll is no tap.
  heard.length = 0;
  endUnlessPinch(sendTo(pan, "pointerdown"), end);
  sendTo(pan, "pointerup");
  vi.advanceTimersByTime(400);
  expect(heard).toEqual(["end"]);
  endUnlessPinch(sendTo(pan, "pointerdown"), end);
  sendTo(pan, "pointercancel");
  expect(heard).toEqual(["end", "end"]);
  endUnlessPinch(sendTo(document.getElementById("page")!, "pointerdown"), end);
  sendTo(document.getElementById("page")!, "pointerup");
  expect(heard).toEqual(["end", "end", "end"]);
  vi.useRealTimers();
});
