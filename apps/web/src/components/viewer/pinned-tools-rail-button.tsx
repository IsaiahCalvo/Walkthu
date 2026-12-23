"use client";

import { getPinnedToolsStore, usePinnedTools, type PinnedToolsStore } from "./pinned-tools";
import { PinIcon } from "./pinned-tools-toggle";
import { usePhoneWidth } from "./use-phone-width";

// Hidden, the pinned tools bar leaves its pin in the left rail, so it is one
// press to bring it back (owner 2026-11-15, the same in Survey's rail).
export function PinnedToolsRailButton({
  store: suppliedStore,
}: {
  store?: PinnedToolsStore;
}) {
  const store = suppliedStore ?? getPinnedToolsStore();
  const { visible } = usePinnedTools(store);
  // On a phone the hidden bar folds to a pin button of its own.
  const isPhone = usePhoneWidth();
  if (visible || isPhone) return null;
  return (
    <div data-rail-extra className="flex justify-center">
      <button
        type="button"
        data-testid="pinned-tools-rail-show"
        aria-label="Show pinned tools"
        title="Show pinned tools"
        onClick={() => store.setVisible(true)}
        className="flex h-10 w-10 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] active:bg-[var(--pressed)] active:transition-none hover:text-[var(--text-primary)]"
      >
        <PinIcon className="h-5 w-5" />
      </button>
    </div>
  );
}
