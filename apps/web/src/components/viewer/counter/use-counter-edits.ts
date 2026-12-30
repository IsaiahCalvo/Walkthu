"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import { counterPageSize, counterPages, patchedCounter, resizedCounter, withCounterNumbers, type CountPatch } from "@/lib/counter-marks";
import { buildCounterSeriesOrderUpdates } from "@/vendor/survey-viewer/src/utils/counterNumbering";
import { getMarkupPageSize } from "../markups/markups-store";
import { isMarkOnItsWay } from "../stroke-layer/stroke-outbox";
import {
  COUNTER_REQUEST_EVENT,
  getCounterTool,
  nextPin,
  openCounterDocument,
  setCounterTool,
  setShownNumbers,
  type CounterRequest,
} from "./counter-store";

type Marks = Record<string, AnnotationRecord[]>;
type Change = { annotation: AnnotationRecord; stroke: AnnotationStroke };

/**
 * The walk's marks with every pin's number counted over the whole document.
 * A count can run over pages, so the pages not seen yet are read first; until
 * then a pin keeps the number it was saved with.
 */
export function useNumberedCounters({
  walkthroughId,
  marks,
  armed,
  loadAll,
}: {
  walkthroughId: string;
  marks: Marks;
  /** The Counter is the tool in hand. */
  armed: boolean;
  loadAll: () => Promise<void>;
}): Marks {
  const needed = armed || Object.values(marks).some((list) => list.some((mark) => mark.stroke.counter));
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!needed || loadedFor === walkthroughId) return;
    let live = true;
    loadAll().then(
      () => {
        if (live) setLoadedFor(walkthroughId);
      },
      // Off line: the saved numbers stay, and the next change tries again.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [loadAll, loadedFor, needed, walkthroughId]);
  const whole = loadedFor === walkthroughId;
  const numbered = useMemo(() => (needed && whole ? withCounterNumbers(marks) : marks), [marks, needed, whole]);
  useEffect(() => {
    if (needed) setShownNumbers(Object.values(numbered).flat());
  }, [needed, numbered]);
  return numbered;
}

/** Changes to whole counts, from the toolbar, the quick bar and the Properties panel. */
export function useCounterEdits({
  walkthroughId,
  active,
  marks,
  savedAnnotation,
  previewStrokes,
  updateOne,
  updateMany,
  deleteMarks,
}: {
  walkthroughId: string;
  active: boolean;
  marks: Marks;
  savedAnnotation: (annotation: AnnotationRecord) => AnnotationRecord;
  previewStrokes: (strokes: ReadonlyMap<string, AnnotationStroke> | null) => void;
  updateOne: (annotation: AnnotationRecord, stroke: AnnotationStroke) => Promise<unknown>;
  /** Saves the changes as one Undo step. */
  updateMany: (changes: Change[]) => Promise<unknown>;
  deleteMarks: (marks: AnnotationRecord[]) => void;
}) {
  const live = useRef({ marks, savedAnnotation, previewStrokes, updateOne, updateMany, deleteMarks });
  useEffect(() => {
    live.current = { marks, savedAnnotation, previewStrokes, updateOne, updateMany, deleteMarks };
  });
  useEffect(() => {
    if (active) openCounterDocument(walkthroughId);
  }, [active, walkthroughId]);

  const save = useCallback((changes: Change[]) => {
    const { updateOne: one, updateMany: many, previewStrokes: preview } = live.current;
    if (changes.length === 1 || changes.some(({ annotation }) => isMarkOnItsWay(annotation.id))) {
      for (const { annotation, stroke } of changes) void one(annotation, stroke);
    } else if (changes.length > 0) {
      void many(changes);
    }
    preview(null);
  }, []);

  const patchCount = useCallback(
    (seriesId: string, patch: CountPatch, phase?: "preview" | "commit" | "cancel") => {
      if (phase === "cancel") {
        live.current.previewStrokes(null);
        return;
      }
      const changes = Object.values(live.current.marks)
        .flat()
        .filter(({ stroke }) => stroke.counter?.seriesId === seriesId && !stroke.locked)
        .flatMap((mark) => {
          const annotation = live.current.savedAnnotation(mark);
          const stroke = patchedCounter(annotation.stroke, patch);
          return JSON.stringify(stroke) === JSON.stringify(annotation.stroke) ? [] : [{ annotation, stroke }];
        });
      if (phase === "preview") {
        live.current.previewStrokes(new Map(changes.map(({ annotation, stroke }) => [annotation.id, stroke])));
        return;
      }
      if (getCounterTool().seriesId === seriesId) {
        const { pinColor, pinOpacity, numberColor } = patch;
        setCounterTool({
          ...(pinColor === undefined ? {} : { pinColor }),
          ...(pinOpacity === undefined ? {} : { pinOpacity }),
          ...(numberColor === undefined ? {} : { numberColor }),
        });
      }
      save(changes);
    },
    [save],
  );

  useEffect(() => {
    if (!active) return;
    const onRequest = (event: Event) => {
      const request = (event as CustomEvent<CounterRequest>).detail;
      if (request.walkthroughId !== walkthroughId) return;
      const { marks: byPage } = live.current;
      if (request.kind === "patch") {
        patchCount(request.seriesId, request.patch, request.phase);
        return;
      }
      if (request.kind === "delete") {
        const pins = Object.values(byPage).flat().filter(({ stroke }) => stroke.counter?.seriesId === request.seriesId);
        if (pins.length > 0) live.current.deleteMarks(pins);
        return;
      }
      if (request.kind === "size") {
        for (const [pageKey, list] of Object.entries(byPage)) {
          const mark = list.find(({ id }) => id === request.annotationId);
          if (!mark || mark.stroke.locked) continue;
          const page = counterPageSize(mark.stroke.points, getMarkupPageSize(pageKey));
          const annotation = live.current.savedAnnotation(mark);
          save([{ annotation, stroke: resizedCounter(annotation.stroke, request.sizePt, page) }]);
        }
        return;
      }
      const plan = buildCounterSeriesOrderUpdates(counterPages(byPage), request.seriesIds);
      const order = new Map(
        plan.updates.flatMap(({ json }) => json.objects.map(({ id, data }) => [id, data.seriesOrder] as const)),
      );
      save(
        Object.values(byPage).flat().flatMap((mark) => {
          const seriesOrder = order.get(mark.id);
          const annotation = live.current.savedAnnotation(mark);
          const { counter } = annotation.stroke;
          if (!counter || seriesOrder === undefined || counter.seriesOrder === seriesOrder) return [];
          return [{ annotation, stroke: { ...annotation.stroke, counter: { ...counter, seriesOrder } } }];
        }),
      );
    };
    window.addEventListener(COUNTER_REQUEST_EVENT, onRequest);
    return () => window.removeEventListener(COUNTER_REQUEST_EVENT, onRequest);
  }, [active, patchCount, save, walkthroughId]);

  const nextCounterPin = useCallback(() => nextPin(Object.values(live.current.marks).flat()), []);
  return { patchCount, nextCounterPin };
}
