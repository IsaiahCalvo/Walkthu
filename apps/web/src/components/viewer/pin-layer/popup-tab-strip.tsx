"use client";

import { slideTab, tabDirection } from "@/vendor/survey-viewer/src/mobile/tabSlide.js";
import "@/vendor/survey-viewer/src/mobile/phoneDrawers.css";
import { tabLineAt } from "../phone-hub-tabs";
import { AudioIcon, MediaIcon, NotesIcon } from "./popup-icon-row";
import type { PopupTab } from "./popup-model";

const POPUP_TABS = [
  { tab: "notes", label: "Notes", Icon: NotesIcon },
  { tab: "audio", label: "Audio", Icon: AudioIcon },
  { tab: "media", label: "Media", Icon: MediaIcon },
] as const;
const TAB_IDS = POPUP_TABS.map(({ tab }) => tab);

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
      aria-label="Node content"
      className="phone-tab-line flex items-stretch gap-0 border-b border-[var(--divider-on-surface)] [--tab-gap:0px] [--tab-pad:0px]"
      style={tabLineAt(TAB_IDS, activeTab)}
    >
      {POPUP_TABS.map(({ tab, label, Icon }) => {
        const selected = activeTab === tab;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-label={label}
            title={label}
            onClick={(event) => {
              // The open tab's body stands right under the strip: it slides
              // away and the new one comes in from the pressed side.
              const body = event.currentTarget.parentElement?.nextElementSibling;
              if (!selected && body instanceof HTMLElement) {
                slideTab(body, tabDirection(TAB_IDS, activeTab, tab));
              }
              onSelectTab(tab);
            }}
            data-testid={`popup-tab-${tab}`}
            className={`flex flex-1 items-center justify-center px-2 py-1.5 transition-colors ${
              selected
                ? "text-[var(--text-primary)]"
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
