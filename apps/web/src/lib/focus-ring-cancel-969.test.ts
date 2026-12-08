// @vitest-environment jsdom
// Codex on #969 (third look): two ways a focus move that wasn't the key's
// still turned rings on. A held Space, then Escape, then Space up counted
// Escape's focus return as Space's press. And leaving the window or hiding
// the page didn't end the watch, so a focus move on return counted.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { installFocusRingSource } from "./focus-ring-source";

const ring = () => document.documentElement.getAttribute("data-focus-ring");
const key = (type: "keydown" | "keyup", k: string) => window.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true }));

let stop: () => void;
let opener: HTMLButtonElement;
let inBox: HTMLButtonElement;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<button id="opener">Delete</button><button id="in-box">Cancel</button>';
  opener = document.getElementById("opener") as HTMLButtonElement;
  inBox = document.getElementById("in-box") as HTMLButtonElement;
  stop = installFocusRingSource(window);
  window.dispatchEvent(new Event("pointerdown"));
});

afterEach(() => {
  stop();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute("data-focus-ring");
  document.body.innerHTML = "";
  vi.useRealTimers();
});

it("never counts Escape's focus return as a held Space's press", () => {
  inBox.focus();
  key("keydown", " ");
  key("keydown", "Escape");
  opener.focus();
  key("keyup", " ");
  vi.advanceTimersByTime(50);
  expect(ring()).toBe("pointer");
});

it("ends the watch when the window loses focus", () => {
  opener.focus();
  key("keydown", "Enter");
  window.dispatchEvent(new Event("blur"));
  inBox.focus();
  vi.advanceTimersByTime(100);
  expect(ring()).toBe("pointer");
});

it("ends the watch when the page is hidden", () => {
  opener.focus();
  key("keydown", "Enter");
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  inBox.focus();
  vi.advanceTimersByTime(100);
  expect(ring()).toBe("pointer");
});

it("still counts a Space that opens a box on key up", () => {
  opener.focus();
  key("keydown", " ");
  inBox.focus();
  key("keyup", " ");
  expect(ring()).toBe("keyboard");
});

// Codex on #969 (fourth look): a Shift tap while Space is held must not
// clear it; the browser still presses the button on Space up.
it("still counts a held Space after a Shift, Control, Alt or Meta tap", () => {
  for (const modifier of ["Shift", "Control", "Alt", "Meta"]) {
    window.dispatchEvent(new Event("pointerdown"));
    opener.focus();
    key("keydown", " ");
    key("keydown", modifier);
    key("keyup", modifier);
    inBox.focus();
    key("keyup", " ");
    expect(ring(), modifier).toBe("keyboard");
  }
});
