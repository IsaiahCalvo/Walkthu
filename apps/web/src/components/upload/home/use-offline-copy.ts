"use client";

import { useCallback } from "react";
import {
  makeAvailableOffline,
  removeOfflineCopy,
  useOfflineCopies,
} from "@/lib/desktop/offline-copies";
import { canKeepOffline } from "@/lib/desktop/desktop-app";
import { isNewWalk } from "@/lib/desktop/new-walk-list";
import type { OfflineCopy } from "./walkthrough-card-menu";
import type { HomeToastInput } from "./home-toast";
import type { Walkthrough } from "./home-types";
import { loadFailedWords } from "@/lib/unplanned-failure-words";

/** Make available offline / Remove offline copy, in Survey's words
 * (offlineDocumentActions.js). */
export function useOfflineCopy(userId: string | undefined, showToast: (toast: HomeToastInput) => void) {
  const copies = useOfflineCopies();
  const canKeep = Boolean(userId) && canKeepOffline();

  const toggle = useCallback(async (doc: Walkthrough) => {
    if (!userId) return;
    if (copies.get(doc.id) === "saving") return;
    if (copies.get(doc.id) === "kept") {
      const done = await removeOfflineCopy(doc.id).catch(() => null);
      showToast(done === "removed"
        ? { text: `${doc.name} is no longer kept on this device` }
        : {
          kind: "error",
          text: done === "unsent"
            ? "This document has changes that aren’t sent yet. Connect to the internet, then remove it."
            : "Couldn’t remove the offline copy. Try again.",
        });
      return;
    }
    const kept = await makeAvailableOffline(userId, doc.id);
    showToast(kept
      ? { text: `${doc.name} is available offline on this device` }
      : { kind: "error", text: loadFailedWords("Couldn’t keep this document on this device") });
  }, [copies, showToast, userId]);

  return {
    /** Off where nothing can be kept, and for a walk not on the server yet. */
    canKeep: (id: string) => canKeep && !isNewWalk(id),
    stateOf: (id: string): OfflineCopy => copies.get(id) ?? "none",
    toggle,
  };
}
