"use client";

import { SuiteIcon } from "@/components/ui/suite-icon";
import { iconPin } from "@/vendor/survey-look/suiteIcons";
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

export function PinIcon({ className }: { className: string }) {
  return <SuiteIcon icon={iconPin} className={className} />;
}
