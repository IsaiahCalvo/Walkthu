"use client";

import { useContext, useEffect, useState, type ComponentType } from "react";
import { NotesLoadedContext } from "./notes-loaded-context";
import type { TipTapEditorProps } from "./tiptap-editor";
import { Skeleton, SkeletonBlock } from "@/components/skeleton/skeleton";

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
