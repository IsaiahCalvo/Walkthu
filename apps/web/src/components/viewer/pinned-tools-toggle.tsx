"use client";

import { getPinnedToolsStore, usePinnedTools, type PinnedToolsStore } from "./pinned-tools";
import { TOP_BAR_BUTTON } from "./top-bar-button";

/**
 * Shows or hides the pinned tools bar. Survey's button: the same pin, the
 * same words, first in the top bar's right-hand cluster (SUITE-RULES,
 * "Where things sit"). Pinning a tool is the bar's own + button.
 */
export function PinnedToolsToggle({
  store: suppliedStore,
}: {
  store?: PinnedToolsStore;
}) {
  const store = suppliedStore ?? getPinnedToolsStore();
  const { visible } = usePinnedTools(store);
  return (
    // Not on a phone: hidden there, the bar folds to its own pin button.
    <span
      className="inline-flex phone:hidden"
      data-tip={visible ? "Hide pinned tools" : "Show pinned tools"}
      data-tip-side="below"
    >
      <button
        type="button"
        data-testid="pinned-tools-toggle"
        aria-label="Pinned tools"
        aria-pressed={visible}
        onClick={() => store.setVisible(!visible)}
        className={TOP_BAR_BUTTON}
      >
        <PinIcon className="h-4 w-4" />
      </button>
    </span>
  );
}

/** Lucide's `pin` (ISC) at the chrome's 1.5 stroke: Survey's PinIcon. */
export function PinIcon({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </svg>
  );
}
