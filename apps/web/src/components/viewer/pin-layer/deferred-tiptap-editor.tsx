"use client";

import { useContext, useEffect, useState, type ComponentType } from "react";
import { NotesLoadedContext } from "./notes-loaded-context";
import type { TipTapEditorProps } from "./tiptap-editor";

export function DeferredTipTapEditor(props: TipTapEditorProps) {
  const [Editor, setEditor] = useState<ComponentType<TipTapEditorProps> | null>(
    null,
  );
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const notesLoaded = useContext(NotesLoadedContext);

  useEffect(() => {
    let active = true;
    void import("./tiptap-editor")
      .then((mod) => {
        if (active) setEditor(() => mod.TipTapEditor);
      })
      .catch(() => {
        console.error("[notes:editor-load-failed]");
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  if (loadFailed) {
    return (
      <div
        role="alert"
        className="flex min-h-[84px] items-center justify-center gap-2 rounded border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 text-[12px] text-[var(--text-muted)]"
      >
        <span>Couldn’t load notes editor.</span>
        <button
          type="button"
          className="text-[var(--text-primary)] underline"
          onClick={() => {
            setLoadFailed(false);
            setLoadAttempt((attempt) => attempt + 1);
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  if (!Editor || !notesLoaded) {
    return (
      <div
        aria-label={notesLoaded ? "Loading notes editor" : "Loading notes"}
        className="h-full min-h-[84px] w-full animate-pulse rounded bg-[var(--bg-elev-1)]"
      />
    );
  }
  return <Editor {...props} />;
}
