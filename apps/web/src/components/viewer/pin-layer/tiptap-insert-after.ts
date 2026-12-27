import type { Editor, JSONContent } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

/**
 * Puts a picture, video or drawing at the cursor, or right after what is
 * picked, and the cursor on the line below it. TipTap's own insert commands
 * take the place of what is picked and leave the new thing picked, so the next
 * picture, or the next word typed, wiped it out.
 */
export function insertAfterSelection(
  editor: Editor,
  content: JSONContent,
  at: number = editor.state.selection.to,
): boolean {
  return editor
    .chain()
    .focus()
    .insertContentAt(at, content)
    .command(({ tr }) => {
      const { $to } = tr.selection;
      const after = $to.pos;
      if (!$to.nodeAfter?.isTextblock) {
        const line = $to.parent.type.contentMatch.defaultType?.create();
        // In the middle of a line already: the cursor is where it should be.
        if (!line || $to.parent.isTextblock) return true;
        tr.insert(after, line);
      }
      tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
      return true;
    })
    .run();
}
