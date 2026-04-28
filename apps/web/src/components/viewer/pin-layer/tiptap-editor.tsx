"use client";

import { useEffect } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import Placeholder from "@tiptap/extension-placeholder";
import { TipTapToolbar } from "./tiptap-toolbar";
import {
  TIPTAP_EDITOR_PROSE_CLASS,
  TIPTAP_EDITOR_COMPACT_MIN_H,
  TIPTAP_EDITOR_FULL_MIN_H,
  TIPTAP_EDITOR_FOCUS_UNDERLINE_CLASS,
} from "./tiptap-editor-styles";

export type TipTapEditorDensity = "compact" | "full";

export type TipTapEditorProps = {
  /** TipTap JSON string from notes.text (D-32), or null for empty. */
  content: string | null;
  placeholder: string;
  density: TipTapEditorDensity;
  /** Receives the updated TipTap JSON string; debounce upstream before saving. */
  onChange: (json: string) => void;
  onFocus?: () => void;
};

/**
 * SSR-safe TipTap rich-text editor wrapper.
 *
 * Critical: `immediatelyRender: false` is mandatory per RESEARCH.md Pitfall 1 to
 * avoid React 19 + Next 16 SSR hydration mismatches. This prop must never be removed.
 *
 * Content sync: when the `content` prop changes externally (e.g. popup ↔ sidebar
 * sharing the same node), a `useEffect` calls `editor.commands.setContent(...)` to
 * stay in sync (RESEARCH.md Pitfall 10 / T-03-07-01).
 */
export function TipTapEditor({
  content,
  placeholder,
  density,
  onChange,
  onFocus,
}: TipTapEditorProps): React.ReactElement | null {
  const minHeightClass =
    density === "compact" ? TIPTAP_EDITOR_COMPACT_MIN_H : TIPTAP_EDITOR_FULL_MIN_H;

  const editor = useEditor({
    immediatelyRender: false,               // RESEARCH.md Pitfall 1 — SSR hydration safety
    extensions: [
      StarterKit,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Placeholder.configure({ placeholder }),
    ],
    content: content ? (JSON.parse(content) as object) : null,
    editorProps: {
      attributes: {
        class: `${TIPTAP_EDITOR_PROSE_CLASS} ${minHeightClass}`,
      },
    },
    onUpdate: ({ editor: e }) => {
      onChange(JSON.stringify(e.getJSON()));
    },
    onFocus: () => {
      onFocus?.();
    },
  });

  // RESEARCH.md Pitfall 10 / T-03-07-01: sync external content changes (popup ↔ sidebar).
  // When the `content` prop changes (e.g. the user edited notes in the sidebar and the
  // popup's content prop is refreshed), update the editor without emitting onUpdate.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const current = JSON.stringify(editor.getJSON());
    if (current !== content) {
      editor.commands.setContent(content ? (JSON.parse(content) as object) : null, { emitUpdate: false });
    }
    // Deliberately omit `editor` from deps — editor identity is stable for the component lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  if (!editor) return null;

  return (
    <div className={TIPTAP_EDITOR_FOCUS_UNDERLINE_CLASS}>
      <TipTapToolbar editor={editor} density={density} />
      <EditorContent editor={editor} />
    </div>
  );
}
