// @vitest-environment jsdom
// #924: on a phone held at 360 or 390 wide (and in landscape), the Home tab's
// chip sat over the Documents link and the app switcher's heading. A device
// that cannot hover never raises a chip from the pointer; the keyboard still
// can.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOOLTIP_DELAY_MS, installTooltipHost } from "./tooltip-host";

const pointer = (type: string, target: Element, pointerType = "mouse") => {
  const event = new MouseEvent(type, { bubbles: true });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  target.dispatchEvent(event);
};

const chipOpen = () => document.querySelector<HTMLElement>(".app-tooltip")?.dataset.open === "true";

function setHover(canHover: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query === "(any-hover: none)" ? !canHover : false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      onchange: null,
      dispatchEvent: () => false,
    }),
  });
}

describe("tooltip host on a device with no hover", () => {
  let stop: (() => void) | null = null;
  let home: HTMLButtonElement;

  beforeEach(() => {
    vi.useFakeTimers();
    stop = installTooltipHost(window);
    home = document.createElement("button");
    home.setAttribute("aria-label", "Home tab");
    home.setAttribute("data-tip", "Home");
    document.body.appendChild(home);
  });

  afterEach(() => {
    stop?.();
    stop = null;
    document.documentElement.removeAttribute("data-focus-ring");
    document.body.innerHTML = "";
    Reflect.deleteProperty(window, "matchMedia");
    vi.useRealTimers();
  });

  it("raises no chip from a mouse-type event where nothing can hover", () => {
    setHover(false);
    pointer("pointerover", home);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS * 2);
    expect(chipOpen()).toBe(false);
  });

  it("still raises one where a mouse can hover", () => {
    setHover(true);
    pointer("pointerover", home);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    expect(chipOpen()).toBe(true);
  });

  it("still shows one for keyboard focus where nothing can hover", () => {
    setHover(false);
    document.documentElement.setAttribute("data-focus-ring", "keyboard");
    home.focus();
    expect(chipOpen()).toBe(true);
  });

  it("shows none when typing on a phone hands focus back to a button", () => {
    setHover(false);
    pointer("pointerdown", document.body, "touch");
    pointer("pointerup", document.body, "touch");
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    document.documentElement.setAttribute("data-focus-ring", "keyboard");
    home.focus();
    expect(chipOpen()).toBe(false);
    home.blur();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    home.focus();
    expect(chipOpen()).toBe(true);
  });
});
