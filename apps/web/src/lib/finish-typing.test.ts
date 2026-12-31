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

it("ends the typing as the page is asked to go, and gives the field back to someone who stays", async () => {
  const { field, saved } = typing();
  const stop = finishTypingOnLeave();
  window.dispatchEvent(new Event("beforeunload"));
  expect(saved).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(document.activeElement).toBe(field));
  stop();
});

it("counts a phone's app going behind as leaving, and a computer's not", () => {
  const { field, saved } = typing();
  const stop = finishTypingOnLeave();
  const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  const media = vi.fn(() => ({ matches: false }));
  vi.stubGlobal("matchMedia", media);
  window.dispatchEvent(new Event("visibilitychange"));
  expect(document.activeElement).toBe(field);
  media.mockReturnValue({ matches: true });
  window.dispatchEvent(new Event("visibilitychange"));
  expect(saved).toHaveBeenCalledTimes(1);
  hidden.mockRestore();
  vi.unstubAllGlobals();
  stop();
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
