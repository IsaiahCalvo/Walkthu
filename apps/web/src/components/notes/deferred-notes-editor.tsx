"use client";

import { useEffect, useState, type ComponentType } from "react";
import type { NotesEditorProps } from "./notes-editor";
import { cachedNotesEditor, loadNotesEditor, preloadNotesEditor } from "./preload-notes-editor";

export function DeferredNotesEditor(props: NotesEditorProps) {
  const [Editor, setEditor] = useState<ComponentType<NotesEditorProps> | null>(() => cachedNotesEditor());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    // Native code/CSS can load alongside the React chunk rather than after it.
    void preloadNotesEditor().catch(() => {});
    void loadNotesEditor().then((component) => {
      if (active) setEditor(() => component);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);
  if (failed) return <div role="alert" className="p-3 text-xs text-[var(--text-secondary)]">
    Couldn&apos;t load Notes. Your content is unchanged.
    <button type="button" className="ml-2 underline" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Retry</button>
  </div>;
  if (!Editor) return <div role="status" aria-label="Loading Notes" className="min-h-20 animate-pulse bg-[var(--bg-elev-1)]" />;
  return <Editor {...props} />;
}
