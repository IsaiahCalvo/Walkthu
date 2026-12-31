// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { finishTyping, finishTypingOnLeave } from "./finish-typing";

afterEach(() => {
  document.body.innerHTML = "";
});

function typing() {
  document.body.innerHTML = '<textarea></textarea><button>Go</button>';
  const field = document.querySelector("textarea")!;
  const saved = vi.fn();
  field.addEventListener("blur", saved);
  field.focus();
  return { field, saved };
}

it("ends the typing in a walk about to go behind, so its box saves (KAL-1048)", () => {
  const { saved } = typing();
  finishTyping();
  expect(saved).toHaveBeenCalledTimes(1);
});

it("ends the typing before the page goes, and leaves a button alone", () => {
  const { saved } = typing();
  const stop = finishTypingOnLeave();
  window.dispatchEvent(new Event("pagehide"));
  expect(saved).toHaveBeenCalledTimes(1);
  const button = document.querySelector("button")!;
  button.focus();
  window.dispatchEvent(new Event("pagehide"));
  expect(document.activeElement).toBe(button);
  stop();
});

it("ends the typing when a phone puts the app behind, and keeps it on a computer", () => {
  let touch = false;
  let state = "hidden";
  vi.stubGlobal("matchMedia", () => ({ matches: touch }));
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => state as DocumentVisibilityState);
  const { field, saved } = typing();
  const stop = finishTypingOnLeave();
  const change = () => document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  change();
  expect(document.activeElement).toBe(field);
  touch = true;
  state = "visible";
  change();
  expect(saved).not.toHaveBeenCalled();
  state = "hidden";
  // A saver on the document, such as typed-saves.ts, finds the words there.
  const order: string[] = [];
  field.addEventListener("blur", () => order.push("field"));
  const saver = () => order.push("saver");
  document.addEventListener("visibilitychange", saver);
  change();
  expect(order).toEqual(["field", "saver"]);
  document.removeEventListener("visibilitychange", saver);
  stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
