"use client";

import { AudioIcon, MediaIcon, NotesIcon } from "./popup-icon-row";
import type { PopupTab } from "./popup-model";

const POPUP_TABS = [
  { tab: "notes", label: "Notes", Icon: NotesIcon },
  { tab: "audio", label: "Audio", Icon: AudioIcon },
  { tab: "media", label: "Media", Icon: MediaIcon },
] as const;

export function PopupTabStrip({
  activeTab,
  onSelectTab,
}: {
  activeTab: PopupTab;
  onSelectTab: (tab: PopupTab) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Pin content"
      className="flex items-stretch gap-0 border-b border-[var(--divider-on-surface)]"
    >
      {POPUP_TABS.map(({ tab, label, Icon }) => {
        const selected = activeTab === tab;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            id={`popup-tab-${tab}`}
            aria-selected={selected}
            aria-label={label}
            title={label}
            onClick={() => onSelectTab(tab)}
            data-testid={`popup-tab-${tab}`}
            className={`flex flex-1 items-center justify-center px-2 py-1.5 transition-colors ${
              selected
                ? "text-[var(--text-primary)] border-b-2 border-[var(--accent)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Icon />
          </button>
        );
      })}
    </div>
  );
}
