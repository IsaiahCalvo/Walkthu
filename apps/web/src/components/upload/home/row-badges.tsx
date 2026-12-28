import type { WalkthroughLock } from "@/lib/walkthrough-lock-copy";
import { HomeIcon } from "./home-icons";

/** Survey's mark on a locked document, with its label (DocumentsLedger). */
export function LockedBadge({ lock, className }: { lock: WalkthroughLock; className: string }) {
  const words = lock.label ? `Locked: ${lock.label}` : "Locked";
  return (
    <span
      role="img"
      aria-label={words}
      data-tip={words}
      data-tip-side="below"
      data-locked-badge=""
      className={`inline-flex shrink-0 items-center ${className}`}
      style={{ color: "var(--text-muted)" }}
    >
      <HomeIcon name="lock" size={12} />
    </span>
  );
}

/** Survey's mark on a document kept on this device. */
export function OfflineBadge({ className }: { className: string }) {
  return (
    <span
      role="img"
      aria-label="Available offline"
      data-tip="Available offline on this device"
      data-tip-side="below"
      data-offline-badge=""
      className={`inline-flex shrink-0 items-center ${className}`}
      style={{ color: "var(--text-secondary)" }}
    >
      <HomeIcon name="availableOffline" size={12} />
    </span>
  );
}
