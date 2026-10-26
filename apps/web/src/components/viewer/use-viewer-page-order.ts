"use client";

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import {
  publishPageHistory,
  pageAnnotationGate,
  registerPageHistory,
  setPageHistoryPending,
} from "./page-history-bridge";
import {savePageOrderAction} from "@/components/viewer/drawing-actions";
import {copyPageOrderAction} from "@/components/viewer/drawing-actions";
import { refreshCopiedPageContent } from "./refresh-copied-page-content";
import type { PageOrderReference, PageCopyReference } from "@/lib/page-order";

import type { PageHistoryView, PageHistoryViewController } from "./page-history-view";

const EMPTY_ORDER: PageOrderReference[] = [];

export function useViewerPageOrder({
  walkthroughId,
  initialOrder = EMPTY_ORDER,
  initialRevision = 0,
  canEdit,
  view,
}: {
  walkthroughId: string;
  initialOrder?: PageOrderReference[];
  initialRevision?: number;
  canEdit: boolean;
  view?: MutableRefObject<PageHistoryViewController | null>;
}) {
  const [state, setState] = useState(() => ({
    walkthroughId,
    order: initialOrder,
    revision: initialRevision,
    pending: false,
    error: null as string | null,
  }));
  const inFlight = useRef(false);
  const generation = useRef(0);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(
    () => () => {
      generation.current += 1;
    },
    [],
  );
  useEffect(() => {
    const changedDocument = state.walkthroughId !== walkthroughId;
    if (
      !changedDocument &&
      (state.pending || initialRevision <= state.revision)
    )
      return;
    if (changedDocument) {
      view?.current?.end();
      generation.current += 1;
      inFlight.current = false;
    }
    let disposed = false;
    queueMicrotask(() => {
      if (disposed) return;
      const next = {
        walkthroughId,
        order: initialOrder,
        revision: initialRevision,
        pending: false,
        error: null,
      };
      stateRef.current = next;
      setState(next);
    });
    return () => {
      disposed = true;
    };
  }, [
    walkthroughId,
    view,
    initialOrder,
    initialRevision,
    state.walkthroughId,
    state.pending,
    state.revision,
  ]);

  const saveOrder = useCallback(
    async (
      order: PageOrderReference[],
      recordHistory = true,
      copies: PageCopyReference[] = [],
      prepareCopy?: () => Promise<boolean>,
      selection?: string[],
      replayView?: PageHistoryView,
      direction:import("@/lib/drawing-history").HistoryDirection="commit",
    ) => {
      const previous = stateRef.current;
      if (
        !canEdit ||
        inFlight.current ||
        previous.walkthroughId !== walkthroughId
      )
        return false;
      if (JSON.stringify(order) === JSON.stringify(previous.order)) return true;
      const gate = recordHistory
        ? pageAnnotationGate(walkthroughId)
        : undefined;
      if (gate && !gate.tryAcquire()) {
        const next = {
          ...previous,
          error: "Wait for the current change to finish, then try again.",
        };
        stateRef.current = next;
        setState(next);
        return false;
      }
      const requestGeneration = generation.current;
      let orderAcknowledged = false;
      const restoreView = async (snapshot: PageHistoryView, targetOrder: PageOrderReference[], selected?: string[]) => {
        try { return await view?.current?.restore(snapshot, targetOrder, selected); }
        catch {
          if (generation.current === requestGeneration) {
            const viewError = orderAcknowledged
              ? "Pages saved, but the view could not be restored. Reload to reopen the page."
              : "The view could not be restored. Reload to reopen the page.";
            const reason = stateRef.current.error;
            const next = { ...stateRef.current, error: reason ? `${reason} ${viewError}` : viewError };
            stateRef.current = next;
            setState(next);
          }
          return view?.current?.capture();
        }
      };
      const beforeView = view?.current?.capture();
      view?.current?.begin();
      inFlight.current = true;
      setPageHistoryPending(walkthroughId, true);
      const optimistic = { ...previous, order, pending: true, error: null };
      stateRef.current = optimistic;
      setState(optimistic);
      try {
        if (copies.length && prepareCopy && !(await prepareCopy())) {
          if (generation.current !== requestGeneration) return false;
          const next = {
            ...previous,
            pending: true,
            error:
              "Your latest notes could not save. Try again before copying the page.",
          };
          stateRef.current = next;
          setState(next);
          if (beforeView) await restoreView(beforeView, previous.order);
          return false;
        }
        if (generation.current !== requestGeneration) return false;
        const request = {
          walkthroughId,
          expectedRevision: previous.revision,
          order,
        };
        const result = copies.length
          ? await copyPageOrderAction({ ...request, copies },direction)
          : await savePageOrderAction(request,direction);
        if (generation.current !== requestGeneration) return false;
        orderAcknowledged = result.ok;
        const contentLoaded =
          result.ok && copies.length
            ? await refreshCopiedPageContent(walkthroughId)
            : true;
        if (generation.current !== requestGeneration) return false;
        if (result.ok || "conflict" in result) {
          const next = {
            walkthroughId,
            order: result.order,
            revision: result.revision,
            pending: true,
            error: result.ok
              ? contentLoaded
                ? null
                : "Pages copied. Reload to load their notes and files."
              : result.reason,
          };
          stateRef.current = next;
          setState(next);
        } else {
          const next = { ...previous, pending: true, error: result.reason };
          stateRef.current = next;
          setState(next);
        }
        const targetView = result.ok ? replayView ?? beforeView : beforeView;
        const afterView = targetView
          ? await restoreView(targetView, stateRef.current.order, result.ok ? selection : undefined)
          : undefined;
        if (generation.current !== requestGeneration) return false;
        gate?.release();
        if (result.ok && recordHistory)
          publishPageHistory({
            walkthroughId,
            before: previous.order,
            after: result.order,
            ...(beforeView ? { beforeView, afterView } : {}),
          });
        return result.ok;
      } catch {
        if (generation.current === requestGeneration) {
          const next = {
            ...previous,
            pending: true,
            error:
              "Could not save page order. Your previous order has been restored.",
          };
          stateRef.current = next;
          setState(next);
          if (beforeView) await restoreView(beforeView, previous.order);
        }
        return false;
      } finally {
        gate?.release();
        if (generation.current === requestGeneration) {
          view?.current?.end();
          inFlight.current = false;
          const settled = { ...stateRef.current, pending: false };
          stateRef.current = settled;
          setState(settled);
          setPageHistoryPending(walkthroughId, false);
        }
      }
    },
    [canEdit, walkthroughId, view],
  );

  useEffect(
    () =>
      registerPageHistory(walkthroughId, (order, expected, replayView, direction) => {
        if (
          expected &&
          JSON.stringify(expected) !== JSON.stringify(stateRef.current.order)
        ) {
          const next = {
            ...stateRef.current,
            error:
              "Pages changed in another session. Reload before using undo or redo.",
          };
          stateRef.current = next;
          setState(next);
          return Promise.resolve(false);
        }
        return saveOrder(order, false, [], undefined, undefined, replayView, direction);
      }),
    [walkthroughId, saveOrder],
  );

  return {
    order: state.walkthroughId === walkthroughId ? state.order : initialOrder,
    pending: state.pending,
    error: state.error,
    revision: state.revision,
    reportError: (error: string) => {
      const next = { ...stateRef.current, error };
      stateRef.current = next;
      setState(next);
    },
    saveOrder,
  };
}
