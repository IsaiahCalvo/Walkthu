"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { readDraft } from "./pin-draft-persistence";
import { holdTitle, titleGivenOnSave } from "./saved-node-ids";

/**
 * Typing a title updates the node's title on screen at every keystroke, so
 * by blur time the node's current title already equals what was typed. This
 * remembers the title from when editing started, which is what a blur must
 * compare against (and what undo puts back). A Node saved while its Tag is
 * being typed may have got another name than its stand-in showed; then the
 * saved name is the one to compare with, or the server takes the typed Tag
 * for a clash with someone else's rename.
 */
export function useTitleEditBaseline(currentTitle: string, nodeId: string) {
  const baselineRef = useRef<{ title: string; nodeId: string } | null>(null);
  const releaseRef = useRef<(() => void) | null>(null);
  const read = useCallback(() => {
    const started = baselineRef.current;
    return started ? titleGivenOnSave(started.nodeId, nodeId) ?? started.title : null;
  }, [nodeId]);
  const begin = useCallback(() => {
    if (baselineRef.current !== null) return;
    baselineRef.current = { title: currentTitle, nodeId };
    releaseRef.current = holdTitle(nodeId);
  }, [currentTitle, nodeId]);
  const peek = read;
  const take = useCallback(() => {
    const baseline = read() ?? currentTitle;
    baselineRef.current = null;
    releaseRef.current?.();
    releaseRef.current = null;
    return baseline;
  }, [currentTitle, read]);
  useEffect(() => () => releaseRef.current?.(), []);
  return { begin, peek, take };
}

/**
 * A new Node's Tag is selected, ready to be typed over. When the save lands
 * first and gives it another name, that name is selected too, or the next
 * letters would go in behind it.
 */
export function useKeepTagSelected(inputRef: RefObject<HTMLInputElement | null>, titleKey: string) {
  const shownFor = useRef(titleKey);
  useLayoutEffect(() => {
    if (shownFor.current === titleKey) return;
    shownFor.current = titleKey;
    const input = inputRef.current;
    if (input && document.activeElement === input && readDraft(titleKey) === null) input.select();
  }, [inputRef, titleKey]);
}
