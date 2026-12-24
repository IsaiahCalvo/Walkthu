"use client";

import { useEffect, useRef } from "react";
import { isUnreachable } from "@/lib/server-reach";
import { clearDraft, draftKey, readDraft } from "./pin-draft-persistence";
import { savedNodeId } from "./saved-node-ids";
import { finishTag, forgetTag, saveTagSoon } from "./tag-saves";
import { dropTyped } from "./typed-saves";
import type { useTitleEditBaseline } from "./use-title-edit-baseline";

/** One Tag box's saves (tag-saves.ts), for the pop-up, the pill and the side panel. */
export function useTagSaves(
  walkthroughId: string,
  nodeId: string,
  baseline: ReturnType<typeof useTitleEditBaseline>,
) {
  /** What is typed and not finished, and the Node it is for. */
  const typing = useRef<{ nodeId: string; value: string; baseline: string } | null>(null);

  // The Node got its saved id while its Tag was typed: the Tag can go up now.
  useEffect(() => {
    const now = typing.current;
    if (!now || now.nodeId === nodeId || savedNodeId(now.nodeId) !== nodeId) return;
    // The save waiting under the stand-in id would send an older Tag later.
    dropTyped(draftKey.node(walkthroughId, now.nodeId, "title"));
    typing.current = { ...now, nodeId, baseline: baseline.peek() ?? now.baseline };
    saveTagSoon(walkthroughId, nodeId, now.value, typing.current.baseline);
  }, [baseline, nodeId, walkthroughId]);

  // The box can go with the cursor still in it (the card is closed by a key
  // or by code), and then no blur comes.
  useEffect(
    () => () => {
      const left = typing.current;
      if (!left) return;
      typing.current = null;
      const title = left.value.trim() || left.baseline;
      void finishTag(walkthroughId, left.nodeId, title, left.baseline).then((result) => {
        const key = draftKey.node(walkthroughId, savedNodeId(left.nodeId), "title");
        if (!isUnreachable(result) && readDraft(key) === left.value) clearDraft(key);
      }, () => undefined);
    },
    [walkthroughId],
  );

  return {
    typed(value: string) {
      const from = baseline.peek();
      if (from === null) return;
      typing.current = { nodeId, value, baseline: from };
      saveTagSoon(walkthroughId, nodeId, value, from);
    },
    /** Saves the Tag the edit ended on. */
    finish(title: string, from: string) {
      typing.current = null;
      return finishTag(walkthroughId, nodeId, title, from);
    },
    /** The edit ended where it began: what was saved on the way goes back. */
    takeBack(from: string) {
      typing.current = null;
      void finishTag(walkthroughId, nodeId, from, from).catch(() => undefined);
    },
    forget() {
      typing.current = null;
      forgetTag(walkthroughId, nodeId);
    },
  };
}
