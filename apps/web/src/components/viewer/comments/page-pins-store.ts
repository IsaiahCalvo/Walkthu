"use client";

import { useSyncExternalStore } from "react";
import { dismissToast } from "@/vendor/survey-viewer/src/utils/toast";
import type { CommentPin } from "@/lib/annotation-comments";

// Survey's pagePinsStore: one small store for the comments that sit on a spot
// on the page, read by the page layer, the box beside a new one, the open
// card, the Insert row and the Comments panel.

export type PinSpot = CommentPin & { floorId: string; pageIndex: number };

type State = {
  /** The walkthrough in front, once its pages can take a comment on a spot. */
  readyFor: string | null;
  /** The walkthrough in front whose next press on a page puts a comment there. */
  armedFor: string | null;
  /** The spot of a comment that is being written. `returned`: its words came back after the page went. */
  draft: (PinSpot & { walkthroughId: string; returned?: boolean }) | null;
  /** The comment whose card is open on the page. */
  openId: string | null;
  /** A comment being dragged, shown where the pointer has it. */
  moving: (CommentPin & { id: string }) | null;
};

const START: State = { readyFor: null, armedFor: null, draft: null, openId: null, moving: null };
let state = START;
let hint: string | null = null;
const listeners = new Set<() => void>();

/** Survey's "Click the page where the comment goes.": it leaves once the page is pressed. */
export function setPageCommentHint(id: string | null) {
  dismissToast(hint);
  hint = id;
}

export const getPagePins = () => state;

export function setPagePins(patch: Partial<State>) {
  const next = { ...state, ...patch };
  if ((Object.keys(patch) as Array<keyof State>).every((key) => state[key] === next[key])) return;
  state = next;
  if (hint && (state.draft || !state.armedFor)) setPageCommentHint(null);
  listeners.forEach((listener) => listener());
}

export function usePagePins<T>(select: (state: State) => T): T {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => select(state),
    () => select(START),
  );
}

/** Another tool was picked: the page comment is put down, unsaved words with it. */
export const putPageCommentDown = () => setPagePins({ armedFor: null, draft: null });

export const ARM_PAGE_COMMENT_EVENT = "walkthru:arm-page-comment";

/** Asks the viewer in front to put the next press down as a comment. True when it will. */
export function requestPageComment(walkthroughId: string): boolean {
  const event = new CustomEvent<{ walkthroughId: string }>(ARM_PAGE_COMMENT_EVENT, { cancelable: true, detail: { walkthroughId } });
  return window.dispatchEvent(event) === false;
}
