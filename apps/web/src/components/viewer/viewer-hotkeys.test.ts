// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import {
  annotationHistoryDirection,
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
    input.remove();
    editor.remove();
  });

  it("ignores viewer hotkeys while a text draft textarea is focused even if target is body (#491)", () => {
    const draft = document.createElement("textarea");
    draft.setAttribute("data-text-draft", "");
    document.body.append(draft);
    try {
      draft.focus();
      expect(shouldIgnoreViewerHotkeyTarget(document.body)).toBe(true);
    } finally {
      draft.remove();
    }
    expect(shouldIgnoreViewerHotkeyTarget(document.body)).toBe(false);
  });
});
