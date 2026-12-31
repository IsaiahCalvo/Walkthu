// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import "./agree-on-keys";
import { annotationHistoryDirection } from "@/components/viewer/viewer-hotkeys";

const press = (init: KeyboardEventInit, target: EventTarget = document.body) => {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

it("reads Undo and Redo by the letter on a German keyboard, where Y and Z trade places", () => {
  expect(annotationHistoryDirection(press({ key: "y", code: "KeyZ", ctrlKey: true }))).toBe("redo");
  expect(annotationHistoryDirection(press({ key: "z", code: "KeyY", ctrlKey: true }))).toBe("undo");
});

it("gives a Russian key the letter of its place, and leaves words typed in a field alone", () => {
  expect(press({ key: "к", code: "KeyR" }).key).toBe("r");
  const field = document.body.appendChild(document.createElement("input"));
  expect(press({ key: "к", code: "KeyR" }, field).key).toBe("к");
});

it("is the first thing the app loads", () => {
  const main = readFileSync(path.resolve(import.meta.dirname, "../main.tsx"), "utf8");
  expect(/^import .*$/m.exec(main)?.[0]).toBe('import "./lib/agree-on-keys";');
});

it("keeps the Enter and Escape that build a Japanese word from the app", () => {
  const heard: string[] = [];
  const hear = (event: Event) => heard.push((event as KeyboardEvent).key);
  document.body.addEventListener("keydown", hear);
  press({ key: "Enter", keyCode: 229 });
  press({ key: "Escape", keyCode: 229 });
  press({ key: "Enter", keyCode: 13 });
  document.body.removeEventListener("keydown", hear);
  expect(heard).toEqual(["Enter"]);
});
