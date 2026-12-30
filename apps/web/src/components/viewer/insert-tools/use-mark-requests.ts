"use client";

import { useEffect, useRef } from "react";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import { isSameMark } from "../stroke-layer/stroke-layer-model";
import { markRequests } from "./insert-requests";

/** The marks layer's side of the Insert tools: saves what they ask for. */
export function useMarkRequests({
  walkthroughId,
  active,
  marks,
  savedAnnotation,
  place,
  update,
}: {
  walkthroughId: string;
  active: boolean;
  marks: Record<string, AnnotationRecord[]>;
  savedAnnotation: (annotation: AnnotationRecord) => AnnotationRecord;
  /** Saves a new mark on a page; it is the pick. */
  place: (pageKey: string, stroke: AnnotationStroke) => void;
  update: (annotation: AnnotationRecord, stroke: AnnotationStroke) => Promise<unknown>;
}) {
  const live = useRef({ marks, savedAnnotation, place, update });
  useEffect(() => {
    live.current = { marks, savedAnnotation, place, update };
  });
  useEffect(() => {
    if (!active) return;
    return markRequests.listen(walkthroughId, (request) => {
      const { marks: byPage, savedAnnotation: saved, place: put, update: change } = live.current;
      if (request.kind === "place") {
        put(request.pageKey, request.stroke);
        return;
      }
      const mark = Object.values(byPage).flat().find(({ id }) => isSameMark(id, request.annotationId));
      if (!mark?.stroke.link || mark.stroke.locked) return;
      const annotation = saved(mark);
      void change(annotation, { ...annotation.stroke, link: request.link, ...(request.color ? { color: request.color } : {}) });
    });
  }, [active, walkthroughId]);
}
