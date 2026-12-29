"use client";

import { useCallback, useState, type ReactNode } from "react";
import { setWalkthroughLockAction } from "@/app/actions/walkthrough-lock-actions";
import { DIALOG_EXIT_MS } from "@/components/dialog-look";
import { lockChangedHere, lockNow, rememberLockChange, useLockChanges } from "@/lib/walkthrough-lock-changes";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { DocumentLockDialog } from "./document-lock-dialog";
import { useKeptWhileLeaving } from "./home-popover";
import type { HomeToastInput } from "./home-toast";
import type { Walkthrough } from "./home-types";

/** Lock and Unlock document from Home (KAL-1001), as Survey's. */
export function useDocumentLock({ showToast, onChanged }: {
  showToast: (toast: HomeToastInput) => void;
  onChanged?: () => void;
}) {
  const version = useLockChanges();
  const [asking, setAsking] = useState<Walkthrough | null>(null);
  const shown = useKeptWhileLeaving(asking, DIALOG_EXIT_MS);

  /** The rows with each lock as it is now. The same rows when none changed. */
  const withLocks = useCallback((rows: Walkthrough[]): Walkthrough[] => {
    if (version === 0) return rows;
    let changed = false;
    const next = rows.map((row) => {
      const lock = lockNow(row.id, row.lock);
      if (lock === row.lock) return row;
      changed = true;
      return { ...row, lock };
    });
    return changed ? next : rows;
  }, [version]);

  const confirm = async (doc: Walkthrough, label: string): Promise<string | null> => {
    const unlock = Boolean(doc.lock);
    const failed = `Couldn’t ${unlock ? "unlock" : "lock"} the document`;
    try {
      const result = await setWalkthroughLockAction({ walkthroughId: doc.id, locked: !unlock, label: label || null });
      if (!result.ok) return `${failed}. ${result.reason}`;
      rememberLockChange(doc.id, doc.lock, result.lock);
      lockChangedHere.tell(doc.id);
      showToast({ text: unlock ? `Unlocked “${doc.name}”` : `Locked “${doc.name}”` });
      onChanged?.();
      return null;
    } catch (error) {
      return failureWords(failed, error, { alwaysSay: true });
    }
  };

  const node: ReactNode = shown ? (
    <DocumentLockDialog
      key={shown.id}
      leaving={!asking}
      unlock={Boolean(shown.lock)}
      onConfirm={(label) => confirm(shown, label)}
      onClose={() => setAsking(null)}
    />
  ) : null;

  return { withLocks, ask: setAsking, node };
}
