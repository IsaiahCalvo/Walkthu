import { describe, expect, it } from "vitest";
import { noteHasFormatting, noteShownText } from "./noteText";

const doc = (content: unknown[]) => JSON.stringify({ type: "doc", content });
const para = (text?: string) => text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" };

describe("a web note on the phone (KAL-959)", () => {
  it("shows a web note's words, not its JSON", () => {
    expect(noteShownText(doc([para("Room B (typed in Excel Nov 25)")]))).toBe("Room B (typed in Excel Nov 25)");
    expect(noteShownText(doc([para("One"), para(), para("Three")]))).toBe("One\n\nThree");
    expect(noteShownText(doc([{ type: "paragraph", content: [{ type: "text", text: "a" }, { type: "hardBreak" }, { type: "text", text: "b" }] }]))).toBe("a\nb");
    expect(noteShownText(doc([{ type: "bulletList", content: [
      { type: "listItem", content: [para("cable")] }, { type: "listItem", content: [para("camera")] },
    ] }]))).toBe("• cable\n• camera");
  });

  it("leaves plain text and text that only looks like JSON as they are", () => {
    expect(noteShownText("Typed on the phone")).toBe("Typed on the phone");
    expect(noteShownText("{not json")).toBe("{not json");
    expect(noteShownText('{"type":"other"}')).toBe('{"type":"other"}');
  });

  it("knows a note with formatting the phone can't keep", () => {
    expect(noteHasFormatting("plain")).toBe(false);
    expect(noteHasFormatting(doc([para("plain words")]))).toBe(false);
    expect(noteHasFormatting(doc([{ type: "paragraph", content: [{ type: "text", text: "bold", marks: [{ type: "bold" }] }] }]))).toBe(true);
    expect(noteHasFormatting(doc([{ type: "bulletList", content: [{ type: "listItem", content: [para("x")] }] }]))).toBe(true);
  });
});
