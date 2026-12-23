// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { textareaCaretAt } from "./textarea-caret";

// Letters 10px wide on lines 20px high, five to a line.
function field(value: string) {
  const area = document.createElement("textarea");
  area.value = value;
  Object.defineProperties(area, { offsetWidth: { value: 100 }, offsetHeight: { value: 40 } });
  // Shown at twice its size, from (200, 100).
  area.getBoundingClientRect = () => new DOMRect(200, 100, 200, 80);
  document.body.append(area);
  let offset = 0;
  vi.spyOn(document, "createRange").mockReturnValue({
    setStart: (_node: Node, at: number) => { offset = at; },
    collapse: () => {},
    getBoundingClientRect: () => new DOMRect((offset % 5) * 10, Math.floor(offset / 5) * 20, 0, 20),
  } as unknown as Range);
  return area;
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("textareaCaretAt", () => {
  it("finds the nearest gap between letters, whatever the zoom", () => {
    const area = field("abcdefghi");
    // 24px in at double size is 12px in: the gap after the first letter.
    expect(textareaCaretAt(area, 224, 110)).toBe(1);
    // The second line first, then along it.
    expect(textareaCaretAt(area, 262, 150)).toBe(8);
  });

  it("turns the point back for a turned box", () => {
    const area = field("abcdefghi");
    area.getBoundingClientRect = () => new DOMRect(200, 100, 40, 100);
    // A quarter turn clockwise: along the words is down the screen.
    expect(textareaCaretAt(area, 235, 122, 90)).toBe(2);
  });

  it("has no answer off the field or with no words, and leaves nothing behind", () => {
    expect(textareaCaretAt(field("abc"), 10, 10)).toBeNull();
    expect(textareaCaretAt(field(""), 224, 110)).toBeNull();
    expect(document.querySelectorAll("div")).toHaveLength(0);
  });
});
