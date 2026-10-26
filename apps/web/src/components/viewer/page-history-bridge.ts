"use client";
import { useCallback, useSyncExternalStore } from "react";
import type { PageOrderReference } from "@/lib/page-order";
import type { PageHistoryView } from "./page-history-view";
import type { AnnotationMutationGate } from "./stroke-layer/use-annotation-mutation-gate";

const annotationGates = new Map<string, AnnotationMutationGate>();
export function registerPageAnnotationGate(
  walkthroughId: string,
  gate: AnnotationMutationGate,
) {
  annotationGates.set(walkthroughId, gate);
  return () => {
    if (annotationGates.get(walkthroughId) === gate)
      annotationGates.delete(walkthroughId);
  };
}
export function pageAnnotationGate(walkthroughId: string) {
  return annotationGates.get(walkthroughId);
}

type Change = {
  walkthroughId: string;
  before: PageOrderReference[];
  after: PageOrderReference[];
  beforeView?: PageHistoryView;
  afterView?: PageHistoryView;
};
const controllers = new Map<
  string,
  {
    replay: (order: PageOrderReference[],expected?:PageOrderReference[],view?:PageHistoryView,direction?:import("@/lib/drawing-history").HistoryDirection) => Promise<boolean>;
    pending: boolean;
  }
>();
const changes = new Set<(change: Change) => void>();
const pendingListeners = new Set<() => void>();
export function registerPageHistory(
  walkthroughId: string,
  replay: (order: PageOrderReference[],expected?:PageOrderReference[],view?:PageHistoryView,direction?:import("@/lib/drawing-history").HistoryDirection) => Promise<boolean>,
) {
  const controller = { replay, pending: false };
  controllers.set(walkthroughId, controller);
  pendingListeners.forEach((fn) => fn());
  return () => {
    if (controllers.get(walkthroughId) === controller) {
      controllers.delete(walkthroughId);
      pendingListeners.forEach((fn) => fn());
    }
  };
}
export function publishPageHistory(change: Change) {
  changes.forEach((fn) => fn(structuredClone(change)));
}
export function onPageHistory(handler: (change: Change) => void) {
  changes.add(handler);
  return () => {
    changes.delete(handler);
  };
}
export function setPageHistoryPending(walkthroughId: string, pending: boolean) {
  const controller = controllers.get(walkthroughId);
  if (controller) {
    controller.pending = pending;
    pendingListeners.forEach((fn) => fn());
  }
}
export async function replayPageHistory(
  walkthroughId: string,
  order: PageOrderReference[],
  expected?:PageOrderReference[],
  view?:PageHistoryView,
  direction:import("@/lib/drawing-history").HistoryDirection="commit",
) {
  const controller = controllers.get(walkthroughId);
  return controller && !controller.pending
    ? controller.replay(order, expected, view, direction)
    : false;
}
export function usePageHistoryPending(walkthroughId: string) {
  const subscribe = useCallback((fn: () => void) => {
    pendingListeners.add(fn);
    return () => {
      pendingListeners.delete(fn);
    };
  }, []);
  const getSnapshot = useCallback(
    () => controllers.get(walkthroughId)?.pending ?? false,
    [walkthroughId],
  );
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
