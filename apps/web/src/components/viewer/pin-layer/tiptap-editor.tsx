"use client";

import { useEffect, useRef } from "react";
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

  // Plan 03-09: trace mount + initial-content. With immediatelyRender:false the
  // editor is null on the first render and resolves on a later commit, so we
  // log both the construction-time content and the editor-ready state below.
  if (typeof window !== "undefined") {
    console.log("[tiptap:render]", {
      density,
      hasContent: content !== null,
      contentLen: content?.length ?? 0,
    });
  }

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

  // Editor-ready log fires once when the deferred editor instance becomes available.
  const editorReadyLoggedRef = useRef(false);
  useEffect(() => {
    if (!editor || editorReadyLoggedRef.current) return;
    editorReadyLoggedRef.current = true;
    const current = JSON.stringify(editor.getJSON());
    console.log("[tiptap:ready]", {
      density,
      hasIncomingContent: content !== null,
      incomingContentLen: content?.length ?? 0,
      editorJsonLen: current.length,
      isDestroyed: editor.isDestroyed,
    });
  }, [editor, content, density]);

  // RESEARCH.md Pitfall 10 / T-03-07-01: sync external content changes (popup ↔ sidebar).
  // When the `content` prop changes (e.g. the user edited notes in the sidebar and the
  // popup's content prop is refreshed), update the editor without emitting onUpdate.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const current = JSON.stringify(editor.getJSON());
    if (current !== content) {
      console.log("[tiptap:setContent]", {
        density,
        currentLen: current.length,
        incomingLen: content?.length ?? 0,
        currentPreview: current.slice(0, 80),
        incomingPreview: content?.slice(0, 80) ?? null,
      });
      editor.commands.setContent(content ? (JSON.parse(content) as object) : null, { emitUpdate: false });
    }
    // Deliberately omit `editor` from deps — editor identity is stable for the component lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  if (!editor) return null;

  // 1-note experience: clicking anywhere in the wrapper (e.g. the empty space
  // below the last paragraph in the drawer) places the cursor at the end of
  // the document and starts editing. Without this, only clicks landing on the
  // contenteditable element focus the editor — clicks on the wrapper padding
  // do nothing, which feels broken in a tall drawer.
  function handleWrapperClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!editor || editor.isDestroyed) return;
    if (editor.isFocused) return;
    // Skip if the click landed inside the actual editor DOM — TipTap will
    // place the cursor at the click point. We only handle clicks OUTSIDE the
    // editor (toolbar, padding, empty space below content).
    const target = e.target as Element | null;
    if (target && target.closest("[contenteditable='true']")) return;
    if (target && target.closest("button")) return;
    editor.chain().focus("end").run();
  }

  // For "full" density (drawer / future per-pin sidebar) the wrapper fills its
  // parent so clicks below the text still land in the focusable area.
  const layoutClass =
    density === "full"
      ? "flex h-full flex-col cursor-text"
      : "";

  return (
    <div
      className={`${TIPTAP_EDITOR_FOCUS_UNDERLINE_CLASS} ${layoutClass}`.trim()}
      onClick={handleWrapperClick}
    >
      <TipTapToolbar editor={editor} density={density} />
      <EditorContent
        editor={editor}
        className={density === "full" ? "min-h-full flex-1" : undefined}
      />
    </div>
  );
}
