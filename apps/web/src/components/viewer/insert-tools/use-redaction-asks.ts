import { useEffect, useRef, useState } from "react";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { rectFromQuad } from "@/lib/text-markup";
import { savedMarkId } from "../stroke-layer/stroke-layer-model";
import { redactionCards, redactionRequests, type RedactionRequest } from "./insert-requests";

type MarksByPage = Record<string, AnnotationRecord[]>;
type Boxes = RedactionRequest["marks"];

const planOf = (pageKey: string) => pageKey.slice(0, pageKey.lastIndexOf(":"));

/**
 * Every box to cut out: those asked for, and as in Survey every other box shown
 * on the same plan, so one copy can have several places cut out.
 */
export function boxesToCut(asked: Boxes, shownByPage: MarksByPage): Boxes {
  const plans = new Set(asked.map(({ pageKey }) => planOf(pageKey)));
  const shown = Object.entries(shownByPage).flatMap(([pageKey, marks]) =>
    plans.has(planOf(pageKey))
      ? marks.flatMap(({ id, stroke }) =>
          stroke.textMarkup?.kind === "redact"
            ? [{ id: savedMarkId(id), pageKey, rects: stroke.textMarkup.quads.map(rectFromQuad) }]
            : [])
      : []);
  const ids = new Set(shown.map(({ id }) => id));
  return [...asked.filter(({ id }) => !ids.has(id)), ...shown];
}

/** Passes each ask on to the card, with every box shown. Cancel takes the box drawn for it off the page again. */
export function useRedactionAsks({ walkthroughId, isActive, shownByPage, loadAll, remove }: {
  walkthroughId: string | undefined;
  isActive: boolean;
  shownByPage: MarksByPage;
  /** Reads the marks of the pages not looked at yet. */
  loadAll: () => Promise<void>;
  remove: (mark: AnnotationRecord) => void;
}) {
  const [ask, setAsk] = useState<RedactionRequest | null>(null);
  const latest = useRef({ shownByPage, remove });
  useEffect(() => {
    latest.current = { shownByPage, remove };
  }, [remove, shownByPage]);
  const loaded = useRef<Promise<void> | null>(null);

  useEffect(() => {
    if (!isActive || !walkthroughId) return;
    let live = true;
    const stop = redactionRequests.listen(walkthroughId, async (request) => {
      // With no connection the pages looked at so far still count.
      loaded.current ??= loadAll().catch(() => {
        loaded.current = null;
      });
      await loaded.current;
      if (live) setAsk(request);
    });
    return () => {
      live = false;
      stop();
    };
  }, [isActive, loadAll, walkthroughId]);

  useEffect(() => {
    if (!ask) return;
    const { newBoxId } = ask;
    setAsk(null);
    redactionCards.send({
      ...ask,
      marks: boxesToCut(ask.marks, shownByPage),
      onCancel: () => {
        const box = newBoxId
          ? Object.values(latest.current.shownByPage).flat().find(({ id }) => savedMarkId(id) === newBoxId)
          : null;
        if (box) latest.current.remove(box);
      },
    });
  }, [ask, shownByPage]);
}
