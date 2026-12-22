// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { fingerIsDown, focusAfterFingerUp } from "./focus-after-finger-up";

function pointer(type: string, pointerType: string, pointerId = 1) {
  const event = new Event(type, { bubbles: true }) as Event & {
    pointerType: string;
    pointerId: number;
  };
  Object.assign(event, { pointerType, pointerId });
  window.dispatchEvent(event);
}

function field() {
  const input = document.createElement("input");
  document.body.append(input);
  return input;
}

afterEach(() => {
  pointer("pointercancel", "touch", 1);
  document.body.innerHTML = "";
});

describe("focusAfterFingerUp", () => {
  it("focuses at once when no finger is down", () => {
    const input = field();
    focusAfterFingerUp(input);
    expect(document.activeElement).toBe(input);
  });

  it("waits for the finger that opened it to lift, then focuses in that touchend", () => {
    pointer("pointerdown", "touch");
    expect(fingerIsDown()).toBe(true);
    const input = field();
    focusAfterFingerUp(input);
    expect(document.activeElement).not.toBe(input);
    window.dispatchEvent(new Event("touchend"));
    expect(document.activeElement).toBe(input);
  });

  it("does not wait for a mouse press", () => {
    pointer("pointerdown", "mouse");
    const input = field();
    focusAfterFingerUp(input);
    expect(document.activeElement).toBe(input);
  });

  it("leaves the field alone when the touch is cancelled or the card closes first", () => {
    pointer("pointerdown", "touch");
    const a = field();
    focusAfterFingerUp(a);
    window.dispatchEvent(new Event("touchcancel"));
    window.dispatchEvent(new Event("touchend"));
    expect(document.activeElement).not.toBe(a);

    pointer("pointerdown", "touch", 2);
    const b = field();
    const cancel = focusAfterFingerUp(b);
    cancel();
    window.dispatchEvent(new Event("touchend"));
    expect(document.activeElement).not.toBe(b);
    pointer("pointerup", "touch", 2);
  });
});
