"use client";

import { useCallback, useEffect } from "react";
import { pageOrderKey, parsePageOrder, type PageOrderReference } from "@/lib/page-order";
import type { AnnotationHistoryCommand } from "./stroke-layer/annotation-history";
import type { PageCopyRequest, PageOrderSaveResult } from "./use-viewer-page-order";
import { useViewerHistory } from "./viewer-history";

type PageOrderHistoryCommand = AnnotationHistoryCommand<PageOrderReference[]>;

function isPageOrderCommand(value: unknown): value is PageOrderHistoryCommand {
  if (!value || typeof value !== "object") return false;
  const command = value as Partial<PageOrderHistoryCommand>;
  return (
    typeof command.walkthroughId === "string" &&
    parsePageOrder(command.undo) !== null &&
    parsePageOrder(command.redo) !== null
  );
}

/**
 * Page moves and deletes join the viewer's one undo list, so Undo after a
 * delete brings the page back, whatever was done before it.
 */
export function PageOrderHistoryHandler({
  walkthroughId,
  enabled,
  saveOrder,
}: {
  walkthroughId: string;
  enabled: boolean;
  saveOrder: (order: PageOrderReference[]) => Promise<PageOrderSaveResult>;
}) {
  const { register } = useViewerHistory();
  useEffect(() => {
    if (!enabled) return;
    return register("pageOrder", async (direction, command) => {
      if (!isPageOrderCommand(command) || command.walkthroughId !== walkthroughId) {
        return { ok: false };
      }
      const result = await saveOrder(direction === "undo" ? command.undo : command.redo);
      return result.ok ? { ok: true, command } : { ok: false };
    });
  }, [enabled, register, saveOrder, walkthroughId]);
  return null;
}

/** Saves a new page order and records it for Undo once the server agrees. */
export function useSavePageOrderWithHistory(
  walkthroughId: string,
  saveOrder:
    | ((order: PageOrderReference[], copy?: PageCopyRequest) => Promise<PageOrderSaveResult>)
    | undefined,
) {
  const { commit } = useViewerHistory();
  return useCallback(
    // Undo of a copy saves the order without it; the copy's rows stay, so
    // Redo shows it again with its nodes and marks.
    async (order: PageOrderReference[], copy?: PageCopyRequest) => {
      if (!saveOrder) return false;
      const result = await saveOrder(order, copy);
      if (!result.ok) return false;
      if (JSON.stringify(result.before) !== JSON.stringify(result.after)) {
        commit("pageOrder", { walkthroughId, undo: result.before, redo: result.after });
      }
      return true;
    },
    [commit, saveOrder, walkthroughId],
  );
}

/** One change of a run: what the order becomes, and the page it copies. */
export type PageOrderStep = (
  order: PageOrderReference[],
  /** The page the step before this one added. */
  added: string | null,
) => { order: PageOrderReference[]; copy: PageCopyRequest } | null;

/**
 * Copies several pages, one save each (the server copies one page at a time),
 * as ONE undo step. Resolves with the keys of the pages it added; a copy that
 * fails keeps the ones before it.
 */
export function useCopyPagesWithHistory(
  walkthroughId: string,
  saveOrder: (order: PageOrderReference[], copy?: PageCopyRequest) => Promise<PageOrderSaveResult>,
) {
  const { commit } = useViewerHistory();
  return useCallback(
    async (start: PageOrderReference[], steps: readonly PageOrderStep[]): Promise<string[]> => {
      const made: string[] = [];
      let order = start;
      let before: PageOrderReference[] | null = null;
      for (const step of steps) {
        const next = step(order, made[made.length - 1] ?? null);
        if (!next) break;
        const known = new Set(order.map(pageOrderKey));
        const result = await saveOrder(next.order, next.copy);
        if (!result.ok) break;
        before ??= result.before;
        order = result.after;
        // The server may give the copy a later index than the one asked for.
        const added = order.map(pageOrderKey).find((key) => !known.has(key));
        if (added) made.push(added);
      }
      if (before) commit("pageOrder", { walkthroughId, undo: before, redo: order });
      return made;
    },
    [commit, saveOrder, walkthroughId],
  );
}
