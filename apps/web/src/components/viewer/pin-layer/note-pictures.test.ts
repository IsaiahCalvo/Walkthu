import { describe, expect, it } from "vitest";
import type { MediaRecord } from "@/lib/walkthroughs";
import { assertSafeTipTapContent } from "@/lib/tiptap-content-security";
import { findNotePicture, notePictureSrc, savableNote } from "./note-pictures";

const photo = (id: string, at: number): MediaRecord => ({
  id,
  kind: "photo",
  node_id: "n1",
  captured_at_ms: at,
  storage_path: "",
});
const picture = (src: string) => ({ type: "image", attrs: { src } });
const text = { type: "paragraph", content: [{ type: "text", text: "Mount at 9 ft" }] };

describe("pictures in a note", () => {
  it("saves a picture as its photo, which the server takes", () => {
    const doc = { type: "doc", content: [text, picture(notePictureSrc(photo("p1", 5)))] };
    expect(savableNote(doc)).toBe(doc);
    expect(assertSafeTipTapContent(doc)).toEqual({ ok: true });
  });

  it("saves the words while a picture is still going up", () => {
    const cell = { type: "tableCell", content: [text, picture("blob:abc")] };
    const saved = savableNote({ type: "doc", content: [text, picture("blob:abc"), cell] });
    expect(saved.content).toEqual([text, { type: "tableCell", content: [text] }]);
    expect(assertSafeTipTapContent(saved)).toEqual({ ok: true });
  });

  it("finds the photo by id, and in a copied walk by its moment", () => {
    const src = notePictureSrc(photo("p1", 5));
    expect(findNotePicture(src, { n0: [photo("x", 5)], n1: [photo("p1", 9)] })?.id).toBe("p1");
    expect(findNotePicture(src, { n1: [photo("copy", 5)] })?.id).toBe("copy");
    expect(findNotePicture(src, { n1: [photo("other", 6)] })).toBeNull();
  });
});
