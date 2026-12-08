// @vitest-environment jsdom
// Walkthru #969 (tester on 968): opened with Enter, the Delete PDF box's
// button had focus but no ring until a Tab. Enter and Space now count as the
// keyboard when they move focus, as the arrow keys already do. A key that
// moves nothing, and Escape, still leave rings off, so a mouse user who uses
// shortcuts never gets one (owner's report, 2026-10-26).
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LATE_FOCUS_MS, focusSourceFromKey, installFocusRingSource } from "./focus-ring-source";

const ring = () => document.documentElement.getAttribute("data-focus-ring");
const down = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
const up = (key: string) => window.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));

let stop: () => void;
let opener: HTMLButtonElement;
let inBox: HTMLButtonElement;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<button id="opener">Delete</button><button id="in-box">Delete</button>';
  opener = document.getElementById("opener") as HTMLButtonElement;
  inBox = document.getElementById("in-box") as HTMLButtonElement;
  stop = installFocusRingSource(window);
  window.dispatchEvent(new Event("pointerdown"));
  opener.focus();
});

afterEach(() => {
  stop();
  document.documentElement.removeAttribute("data-focus-ring");
  document.body.innerHTML = "";
  vi.useRealTimers();
});

it("reads Enter and Space as maybe the keyboard, Escape as nothing", () => {
  expect(focusSourceFromKey({ key: "Enter", metaKey: false, ctrlKey: false, altKey: false })).toBe("maybe-keyboard");
  expect(focusSourceFromKey({ key: " ", metaKey: false, ctrlKey: false, altKey: false })).toBe("maybe-keyboard");
  expect(focusSourceFromKey({ key: "Escape", metaKey: false, ctrlKey: false, altKey: false })).toBeNull();
});

it("turns rings on when Enter opens a box that takes focus", () => {
  down("Enter");
  inBox.focus();
  vi.runAllTimers();
  expect(ring()).toBe("keyboard");
});

it("turns rings on when Space opens it on key up", () => {
  down(" ");
  vi.runAllTimers();
  expect(ring()).toBe("pointer");
  inBox.focus();
  up(" ");
  vi.runAllTimers();
  expect(ring()).toBe("keyboard");
});

it("leaves rings off when Enter or Space moves nothing", () => {
  down("Enter");
  vi.runAllTimers();
  down(" ");
  up(" ");
  vi.runAllTimers();
  expect(ring()).toBe("pointer");
});

it("leaves rings off when Escape closes a box and focus goes back", () => {
  inBox.focus();
  down("Escape");
  opener.focus();
  vi.runAllTimers();
  expect(ring()).toBe("pointer");
});

// Codex on #969: a dialog can take focus a microtask, a frame or its opening
// motion after the key, past the next task.
it("counts a focus move that comes late, after a frame", () => {
  down("Enter");
  vi.advanceTimersByTime(16);
  expect(ring()).toBe("pointer");
  inBox.focus();
  expect(ring()).toBe("keyboard");
});

it("stops waiting once the late window is over", () => {
  down("Enter");
  vi.advanceTimersByTime(LATE_FOCUS_MS + 1);
  inBox.focus();
  expect(ring()).toBe("pointer");
});

it("stops waiting at a press", () => {
  down("Enter");
  window.dispatchEvent(new Event("pointerdown"));
  inBox.focus();
  expect(ring()).toBe("pointer");
});

// Codex on #969: an Enter that moved nothing, then an Escape that shuts a box
// and sends focus back inside the window, must not turn rings on.
it("never counts an Escape focus return as an earlier key's move", () => {
  down("Enter");
  vi.advanceTimersByTime(50);
  down("Escape");
  inBox.focus();
  expect(ring()).toBe("pointer");
  down("ArrowDown");
  vi.advanceTimersByTime(50);
  down("Escape");
  opener.focus();
  expect(ring()).toBe("pointer");
});

it("counts a move a microtask later", async () => {
  down("Enter");
  queueMicrotask(() => inBox.focus());
  await Promise.resolve();
  expect(ring()).toBe("keyboard");
});

it("counts a move a frame later", () => {
  down("Enter");
  requestAnimationFrame(() => inBox.focus());
  vi.advanceTimersToNextFrame();
  expect(ring()).toBe("keyboard");
});

it("counts a move at 299 ms and not at 301 ms", () => {
  down("Enter");
  setTimeout(() => inBox.focus(), LATE_FOCUS_MS - 1);
  vi.advanceTimersByTime(LATE_FOCUS_MS - 1);
  expect(ring()).toBe("keyboard");
  window.dispatchEvent(new Event("pointerdown"));
  opener.focus();
  down("Enter");
  setTimeout(() => inBox.focus(), LATE_FOCUS_MS + 1);
  vi.advanceTimersByTime(LATE_FOCUS_MS + 1);
  expect(ring()).toBe("pointer");
});
