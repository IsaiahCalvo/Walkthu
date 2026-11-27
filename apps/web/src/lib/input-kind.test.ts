// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { INPUT_KIND_ATTRIBUTE, inputKindFromPointerType, installInputKindTracker } from "./input-kind";

function pointer(type: string, pointerType: string): Event {
  const event = new Event(type, { bubbles: true });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  return event;
}

describe("input kind tracker", () => {
  let stop: (() => void) | undefined;
  afterEach(() => {
    stop?.();
    document.documentElement.removeAttribute(INPUT_KIND_ATTRIBUTE);
  });

  it("maps pointer types, ignoring unknown ones", () => {
    expect(inputKindFromPointerType("pen")).toBe("pen");
    expect(inputKindFromPointerType("touch")).toBe("touch");
    expect(inputKindFromPointerType("mouse")).toBe("mouse");
    expect(inputKindFromPointerType("")).toBeNull();
  });

  it("marks <html> with the input in use, pen hover included", () => {
    stop = installInputKindTracker();
    const root = document.documentElement;
    window.dispatchEvent(pointer("pointermove", "pen"));
    expect(root.getAttribute(INPUT_KIND_ATTRIBUTE)).toBe("pen");
    window.dispatchEvent(pointer("pointerdown", "touch"));
    expect(root.getAttribute(INPUT_KIND_ATTRIBUTE)).toBe("touch");
    window.dispatchEvent(pointer("pointerdown", "mouse"));
    expect(root.getAttribute(INPUT_KIND_ATTRIBUTE)).toBe("mouse");
    window.dispatchEvent(pointer("pointerdown", ""));
    expect(root.getAttribute(INPUT_KIND_ATTRIBUTE)).toBe("mouse");
  });

  it("stops tracking when told to", () => {
    stop = installInputKindTracker();
    stop();
    window.dispatchEvent(pointer("pointerdown", "pen"));
    expect(document.documentElement.hasAttribute(INPUT_KIND_ATTRIBUTE)).toBe(false);
  });
});
