// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import {
  annotationHistoryDirection,
  isNotesInteractionTarget,
  shouldIgnoreViewerHotkeyTarget,
} from "./viewer-hotkeys";

const key = (overrides: Partial<Parameters<typeof annotationHistoryDirection>[0]>) => ({
  key: "z",
  code: "KeyZ",
  ctrlKey: false,
  metaKey: true,
  shiftKey: false,
  altKey: false,
  ...overrides,
});

describe("annotation history hotkeys", () => {
  afterEach(() => { document.body.replaceChildren(); });
  it("supports platform undo and redo without stealing modified chords", () => {
    expect(annotationHistoryDirection(key({}))).toBe("undo");
    expect(annotationHistoryDirection(key({ shiftKey: true }))).toBe("redo");
    expect(
      annotationHistoryDirection(
        key({ key: "y", code: "KeyY", metaKey: false, ctrlKey: true }),
      ),
    ).toBe("redo");
    expect(annotationHistoryDirection(key({ altKey: true }))).toBeNull();
    expect(annotationHistoryDirection(key({ metaKey: false }))).toBeNull();
  });

  it("recognizes editable targets before a history listener consumes the key", () => {
    const input = document.createElement("input");
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    const child = document.createElement("span");
    editor.append(child);
    document.body.append(input, editor);
    expect(shouldIgnoreViewerHotkeyTarget(input)).toBe(true);
    expect(shouldIgnoreViewerHotkeyTarget(child)).toBe(true);
    expect(shouldIgnoreViewerHotkeyTarget(document.body)).toBe(false);
  });

  it.each(["data-notes-shortcut-scope", "data-notes-document", "data-notes-engine-host"])(
    "gives Notes ownership of noneditable canvas and chrome beneath %s",
    (attribute) => {
      const scope = document.createElement("div");
      scope.setAttribute(attribute, "");
      const canvas = document.createElement("div");
      canvas.tabIndex = 0;
      const button = document.createElement("button");
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      button.append(icon);
      scope.append(canvas, button);
      document.body.append(scope);

      for (const target of [scope, canvas, button, icon]) {
        expect(isNotesInteractionTarget(target)).toBe(true);
        expect(shouldIgnoreViewerHotkeyTarget(target)).toBe(true);
      }
      expect(isNotesInteractionTarget(document.body)).toBe(false);
      expect(shouldIgnoreViewerHotkeyTarget(document.body)).toBe(false);
    },
  );

  it("recognizes portaled Notes dialogs and popovers independently of the rail", () => {
    const rail = document.createElement("aside");
    const dialog = document.createElement("dialog");
    dialog.setAttribute("data-notes-shortcut-scope", "");
    const popover = document.createElement("div");
    popover.setAttribute("data-notes-shortcut-scope", "");
    const option = document.createElement("button");
    popover.append(option);
    document.body.append(rail, dialog, popover);

    expect(shouldIgnoreViewerHotkeyTarget(dialog)).toBe(true);
    expect(shouldIgnoreViewerHotkeyTarget(option)).toBe(true);
    expect(shouldIgnoreViewerHotkeyTarget(rail)).toBe(false);
    expect(shouldIgnoreViewerHotkeyTarget(null)).toBe(false);
    expect(shouldIgnoreViewerHotkeyTarget(window)).toBe(false);
  });
});
