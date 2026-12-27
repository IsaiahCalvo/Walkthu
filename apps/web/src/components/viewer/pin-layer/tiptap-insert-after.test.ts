// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { ResizableImage } from "./tiptap-image-node";
import { insertAfterSelection } from "./tiptap-insert-after";

let editor: Editor;
const picture = (id: string) => ({ type: "image", attrs: { src: `/api/media/${id}` } });
const kinds = () =>
  (editor.getJSON().content ?? []).map((node) => node.attrs?.src ?? (node.content?.[0] as { text?: string } | undefined)?.text ?? "");

afterEach(() => editor.destroy());

describe("insertAfterSelection", () => {
  it("keeps every picture when two go in and words follow", () => {
    editor = new Editor({ extensions: [StarterKit, ResizableImage], content: "<p>start</p>" });
    editor.commands.setTextSelection(6);
    insertAfterSelection(editor, picture("a"));
    insertAfterSelection(editor, picture("b"));
    editor.commands.insertContent("typed");
    expect(kinds().filter(Boolean)).toEqual(["start", "/api/media/a", "/api/media/b", "typed"]);
  });

  it("goes after a picked picture, not in its place", () => {
    editor = new Editor({ extensions: [StarterKit, ResizableImage], content: '<img src="/api/media/a"><p>end</p>' });
    editor.commands.setNodeSelection(0);
    insertAfterSelection(editor, picture("b"));
    expect(kinds().filter(Boolean)).toEqual(["/api/media/a", "/api/media/b", "end"]);
  });
});
