import type { AnnotationStroke } from "@/app/actions/annotation-actions";

/**
 * A finished mark made outside the stroke layer (the phone app's Counter
 * number, KAL-953), saved by the walkthrough's stroke layer as one of its own
 * new marks: the same save, and one Undo step in its history.
 */
export const ADD_MARK_EVENT = "walkthrough:add-mark";

export type AddMarkRequest = {
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: AnnotationStroke;
};

export function requestAddMark(detail: AddMarkRequest) {
  window.dispatchEvent(new CustomEvent<AddMarkRequest>(ADD_MARK_EVENT, { detail }));
}
