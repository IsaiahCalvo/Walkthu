"use client";

import { fmtLongDate } from "@/components/upload/home/home-formatters";
import type { WalkthroughLock } from "@/lib/walkthrough-lock-copy";
import { useViewerMode } from "./viewer-mode";

/** Survey's "Document locked" strip (DocumentLockBanner, KAL-49), hung under
 * the top bars between the rails while a locked document is open. */
export function DocumentLockedNote({ lock }: { lock: WalkthroughLock | null }) {
  const { invite, editInvite } = useViewerMode();
  if (!lock) return null;
  const on = fmtLongDate(lock.lockedAt);
  return (
    <div
      role="status"
      data-testid="document-locked-note"
      className="absolute inset-x-0 top-0 z-[65] border-b px-4 py-2 text-[13px] leading-[1.4]"
      style={{ background: "var(--accent-hover)", borderColor: "var(--accent)", color: "var(--on-accent)" }}
    >
      <strong>Document locked.</strong>{" "}
      {`Signed off${on ? ` on ${on}` : ""}${invite || editInvite ? " by its owner" : ""}.`}
      {lock.label ? ` Label: “${lock.label}”.` : ""}{" "}
      Edits are disabled.
    </div>
  );
}
