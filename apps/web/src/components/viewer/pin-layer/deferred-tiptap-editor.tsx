"use client";

import { useContext, useEffect, useState, type ComponentType } from "react";
import { NotesLoadedContext } from "./notes-loaded-context";
import { isNotesEmpty } from "./smart-delete-behavior";
import { PanelEmptyLine } from "./panel-empty-line";
import { useIsReadonly } from "../viewer-mode";
import type { TipTapEditorProps } from "./tiptap-editor";
import { Skeleton, SkeletonBlock } from "@/components/skeleton/skeleton";

/** Fetched ahead (fetch-ahead.ts), so notes open with no internet too. */
export const loadNotesEditor = () => import("./tiptap-editor").then((mod) => mod.TipTapEditor);

export function DeferredTipTapEditor(props: TipTapEditorProps) {
  const [Editor, setEditor] = useState<ComponentType<TipTapEditorProps> | null>(
    null,
  );
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const notesLoaded = useContext(NotesLoadedContext);
  const readonly = useIsReadonly();

  useEffect(() => {
    let active = true;
    void loadNotesEditor()
      .then((loaded) => {
        if (active) setEditor(() => loaded);
      })
      .catch(() => {
        console.error("[notes:editor-load-failed]");
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  // Back online: no need to press Try again.
  useEffect(() => {
    if (!loadFailed) return;
    const again = () => {
      setLoadFailed(false);
      setLoadAttempt((attempt) => attempt + 1);
    };
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [loadFailed]);

  // Someone who can only view has nothing to type here: say so, not a blank box.
  if (readonly && notesLoaded && isNotesEmpty(props.content)) return <PanelEmptyLine>No notes yet</PanelEmptyLine>;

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
          Try again
        </button>
      </div>
    );
  }

  if (!Editor || !notesLoaded) {
    return (
      // Survey's still skeleton lines (KAL-850), not a pulsing slab.
      <Skeleton
        label={notesLoaded ? "Loading notes editor" : "Loading notes"}
        className="flex h-full min-h-[84px] w-full flex-col gap-2 py-1"
      >
        <SkeletonBlock w="72%" h={10} />
        <SkeletonBlock w="54%" h={10} />
        <SkeletonBlock w="63%" h={10} />
      </Skeleton>
    );
  }
  return <Editor {...props} />;
}
