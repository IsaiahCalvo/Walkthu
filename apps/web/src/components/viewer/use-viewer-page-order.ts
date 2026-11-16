"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { copyPageAction, savePageOrderAction } from "@/lib/device-walkthrough/page-order-saves";
import type { PageOrderReference } from "@/lib/page-order";

const EMPTY_ORDER: PageOrderReference[] = [];

type PageOrderState = {
  walkthroughId: string;
  order: PageOrderReference[];
  revision: number;
  pending: boolean;
  error: string | null;
};

/** A page copy that rides along with an order save (Copy page). */
export type PageCopyRequest = { floorId: string; contentPageIndex: number; pageIndex: number };

export type PageOrderSaveResult =
  | { ok: true; before: PageOrderReference[]; after: PageOrderReference[] }
  | { ok: false };

/**
 * The walkthrough's page order, saved one change at a time. The new order
 * shows at once; a failed save puts the old one back, and a save that lost
 * a race with another window shows the order that won.
 */
export function useViewerPageOrder({
  walkthroughId,
  initialOrder = EMPTY_ORDER,
  initialRevision = 0,
  canEdit,
  save = savePageOrderAction,
  copyPage = copyPageAction,
}: {
  walkthroughId: string;
  initialOrder?: PageOrderReference[];
  initialRevision?: number;
  canEdit: boolean;
  save?: typeof savePageOrderAction;
  copyPage?: typeof copyPageAction;
}) {
  const [state, setState] = useState<PageOrderState>(() => ({
    walkthroughId,
    order: initialOrder,
    revision: initialRevision,
    pending: false,
    error: null,
  }));
  // A newer server copy (another walkthrough, or fresher details) wins unless
  // a save of ours is still on its way.
  if (
    state.walkthroughId !== walkthroughId ||
    (!state.pending && initialRevision > state.revision)
  ) {
    setState({
      walkthroughId,
      order: initialOrder,
      revision: initialRevision,
      pending: false,
      error: null,
    });
  }
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  }, [state]);
  const inFlight = useRef(false);

  const saveOrder = useCallback(
    async (order: PageOrderReference[], copy?: PageCopyRequest): Promise<PageOrderSaveResult> => {
      const previous = stateRef.current;
      if (!canEdit || inFlight.current || previous.walkthroughId !== walkthroughId) {
        return { ok: false };
      }
      if (JSON.stringify(order) === JSON.stringify(previous.order)) {
        return { ok: true, before: previous.order, after: previous.order };
      }
      inFlight.current = true;
      const optimistic = { ...previous, order, pending: true, error: null };
      stateRef.current = optimistic;
      setState(optimistic);
      const settle = (next: PageOrderState) => {
        if (stateRef.current.walkthroughId !== walkthroughId) return;
        stateRef.current = next;
        setState(next);
      };
      try {
        const request = { walkthroughId, expectedRevision: previous.revision, order };
        const result = copy ? await copyPage({ ...request, copy }) : await save(request);
        if (result.ok) {
          settle({ walkthroughId, order: result.order, revision: result.revision, pending: false, error: null });
          return { ok: true, before: previous.order, after: result.order };
        }
        if ("conflict" in result) {
          settle({ walkthroughId, order: result.order, revision: result.revision, pending: false, error: result.reason });
        } else {
          settle({ ...previous, pending: false, error: result.reason });
        }
        return { ok: false };
      } catch {
        settle({
          ...previous,
          pending: false,
          error: "Could not save the page order. The old order is back.",
        });
        return { ok: false };
      } finally {
        inFlight.current = false;
      }
    },
    [canEdit, copyPage, save, walkthroughId],
  );

  const clearError = useCallback(() => {
    setState((current) => (current.error ? { ...current, error: null } : current));
  }, []);

  const current = state.walkthroughId === walkthroughId ? state : null;
  return {
    order: current?.order ?? initialOrder,
    pending: current?.pending ?? false,
    error: current?.error ?? null,
    saveOrder,
    clearError,
  };
}
