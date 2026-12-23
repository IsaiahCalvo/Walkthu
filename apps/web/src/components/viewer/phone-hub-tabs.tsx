"use client";

import { RailIcon, type RailIconName } from "./floor-rail-icons";

/**
 * The phone hub's tab row (Survey PDFSidebar.jsx `.mobile-pdf-hub-tabs`,
 * mobilePdfViewer.css): one 40px row under the sheet's handle, the panels'
 * icons centred 14px apart in 34x32 buttons with a 44px touch box, the open
 * one in the accent and the rest in the body ink, no plate and no word
 * (each button carries its name for screen readers). A press tightens the
 * glyph to 92% and lets it go on the state time. No title and no close
 * cross: the sheet closes by a tap outside, a swipe down or Back.
 */
/** The hub's tab row: also the phone workspace sheet's (global-workspace-rail.tsx). */
export const PHONE_HUB_TAB_ROW =
  "flex min-h-10 items-center justify-center gap-[14px] border-b border-[var(--rule)] px-4 py-1";

/** One tab of the row: a 34x32 button with a 44px touch box, no plate. */
export const PHONE_HUB_TAB_BUTTON =
  "relative flex h-8 w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-2xl border-0 bg-transparent p-0 [-webkit-tap-highlight-color:transparent] after:absolute after:-inset-x-[5px] after:-inset-y-1.5 after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus)] [&>svg]:transition-[scale] [&>svg]:duration-[var(--motion-state)] [&>svg]:ease-[var(--ease-state)] active:[&>svg]:[scale:0.92] active:[&>svg]:duration-0 motion-reduce:[&>svg]:[scale:none] motion-reduce:[&>svg]:transition-none";

export function PhoneHubTabs<Id extends string>({
  tabs,
  activeTab,
  onPick,
}: {
  tabs: ReadonlyArray<{ id: Id; label: string; icon: RailIconName }>;
  activeTab: Id;
  onPick: (id: Id) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Document panels"
      data-testid="phone-hub-tabs"
      className={PHONE_HUB_TAB_ROW}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            data-testid={`phone-hub-tab-${tab.id}`}
            aria-label={tab.label}
            aria-pressed={active}
            onClick={() => onPick(tab.id)}
            className={PHONE_HUB_TAB_BUTTON}
          >
            <RailIcon name={tab.icon} size={22} color={active ? "var(--accent)" : "var(--text-secondary)"} />
          </button>
        );
      })}
    </div>
  );
}
