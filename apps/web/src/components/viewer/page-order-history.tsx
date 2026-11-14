"use client";

import { useCallback, useEffect } from "react";
import { parsePageOrder, type PageOrderReference } from "@/lib/page-order";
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
