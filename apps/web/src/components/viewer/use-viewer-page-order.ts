"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  publishPageHistory,
  pageAnnotationGate,
  registerPageHistory,
  setPageHistoryPending,
} from "./page-history-bridge";
import { savePageOrderAction } from "@/app/actions/page-order-actions";
import { copyPageOrderAction } from "@/app/actions/page-copy-actions";
import { refreshCopiedPageContent } from "./refresh-copied-page-content";
import type { PageOrderReference, PageCopyReference } from "@/lib/page-order";

const EMPTY_ORDER: PageOrderReference[] = [];

export function useViewerPageOrder({
  walkthroughId,
  initialOrder = EMPTY_ORDER,
  initialRevision = 0,
  canEdit,
}: {
  walkthroughId: string;
  initialOrder?: PageOrderReference[];
  initialRevision?: number;
  canEdit: boolean;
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
      inFlight.current = true;
      setPageHistoryPending(walkthroughId, true);
      const requestGeneration = generation.current;
      const optimistic = { ...previous, order, pending: true, error: null };
      stateRef.current = optimistic;
      setState(optimistic);
      try {
        if (copies.length && prepareCopy && !(await prepareCopy())) {
          const next = {
            ...previous,
            pending: false,
            error:
              "Your latest notes could not save. Try again before copying the page.",
          };
          stateRef.current = next;
          setState(next);
          return false;
        }
        const request = {
          walkthroughId,
          expectedRevision: previous.revision,
          order,
        };
        const result = copies.length
          ? await copyPageOrderAction({ ...request, copies })
          : await savePageOrderAction(request);
        if (generation.current !== requestGeneration) return false;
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
            pending: false,
            error: result.ok
              ? contentLoaded
                ? null
                : "Pages copied. Reload to load their notes and files."
              : result.reason,
          };
          stateRef.current = next;
          setState(next);
        } else {
          const next = { ...previous, pending: false, error: result.reason };
          stateRef.current = next;
          setState(next);
        }
        gate?.release();
        if (result.ok && recordHistory)
          publishPageHistory({
            walkthroughId,
            before: previous.order,
            after: result.order,
          });
        return result.ok;
      } catch {
        if (generation.current === requestGeneration) {
          const next = {
            ...previous,
            pending: false,
            error:
              "Could not save page order. Your previous order has been restored.",
          };
          stateRef.current = next;
          setState(next);
        }
        return false;
      } finally {
        gate?.release();
        if (generation.current === requestGeneration) {
          inFlight.current = false;
          setPageHistoryPending(walkthroughId, false);
        }
      }
    },
    [canEdit, walkthroughId],
  );

  useEffect(
    () =>
      registerPageHistory(walkthroughId, (order, expected) => {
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
        return saveOrder(order, false);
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
