"use client";

import { getPinnedToolsStore, usePinnedTools, type PinnedToolsStore } from "./pinned-tools";
import { PinIcon } from "./pinned-tools-toggle";
import { SIDE_STRIP_BUTTON } from "./side-rail-look";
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
      <button
        type="button"
        data-testid="pinned-tools-rail-show"
        aria-label="Show pinned tools"
        data-rail-flip="pins"
        data-tip="Show pinned tools"
        data-tip-side="right"
        onClick={() => store.setVisible(true)}
        className={SIDE_STRIP_BUTTON}
      >
        <PinIcon className="h-[18px] w-[18px]" />
      </button>
  );
}
