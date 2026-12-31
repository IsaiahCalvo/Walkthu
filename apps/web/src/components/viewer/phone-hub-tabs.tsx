"use client";

import { useRef, type CSSProperties } from "react";
import { SheetSegmented } from "@/vendor/survey-viewer/src/mobile/SheetSegmented.jsx";
import { slideTab, tabDirection } from "@/vendor/survey-viewer/src/mobile/tabSlide.js";
import "@/vendor/survey-viewer/src/mobile/phoneDrawers.css";
import { RailIcon, type RailIconName } from "./floor-rail-icons";

/**
 * The phone hub's tab row (Survey PDFSidebar.jsx `.mobile-pdf-hub-tabs`,
 * mobilePdfViewer.css, KAL-1064): named tabs that share the sheet's width,
 * each a 22px icon over its word, the open one in the accent and the rest in
 * the body ink, no plate. A press tightens the glyph to 92% and lets it go on
 * the state time. No title and no close cross: the sheet closes by a tap
 * outside, a swipe down or Back.
 */
/**
 * What a press on a tab does before the tab changes: the sheet's old content
 * slides away and the new one comes in from the pressed side (Survey's
 * tabSlide.js). `from` is anything inside the sheet.
 */
export function slideSheetTab(from: Element, tabs: ReadonlyArray<string>, was: string, next: string) {
  const body = from.closest(".phone-sheet")?.querySelector<HTMLElement>(".phone-sheet__body");
  if (body) slideTab(body, tabDirection(tabs, was, next));
}

/** What the row tells the line under its tabs (`.phone-tab-line`, phoneDrawers.css). */
export function tabLineAt(ids: ReadonlyArray<string>, active: string): CSSProperties {
  return { "--tab-count": ids.length, "--tab-at": Math.max(0, ids.indexOf(active)) } as CSSProperties;
}

/** The hub's tab row: also the phone workspace sheet's (global-workspace-rail.tsx). */
export const PHONE_HUB_TAB_ROW =
  "phone-tab-line flex items-center gap-0.5 border-b border-[var(--rule)] px-2 pb-1";

/** One tab of the row: a full finger, its icon over its word. */
export const PHONE_HUB_TAB_BUTTON =
  "flex h-12 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-[3px] rounded-[9px] border-0 bg-transparent p-0 text-[11px] leading-[13px] text-[var(--text-secondary)] transition-[color] duration-[var(--motion-state)] ease-[var(--ease-state)] aria-pressed:text-[var(--accent)] [-webkit-tap-highlight-color:transparent] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus)] [&>svg]:transition-[scale] [&>svg]:duration-[var(--motion-state)] [&>svg]:ease-[var(--ease-state)] active:[&>svg]:[scale:0.92] active:[&>svg]:duration-0 motion-reduce:[&>svg]:[scale:none] motion-reduce:[&>svg]:transition-none";

export function PhoneHubTabs<Id extends string>({
  tabs,
  activeTab,
  onPick,
}: {
  tabs: ReadonlyArray<{ id: Id; label: string; icon: RailIconName }>;
  activeTab: Id;
  onPick: (id: Id) => void;
}) {
  const ids = tabs.map((tab) => tab.id);
  return (
    <div
      role="group"
      aria-label="Document panels"
      data-testid="phone-hub-tabs"
      className={PHONE_HUB_TAB_ROW}
      style={tabLineAt(ids, activeTab)}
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
            onClick={(event) => {
              if (active) return;
              slideSheetTab(event.currentTarget, ids, activeTab, tab.id);
              onPick(tab.id);
            }}
            className={PHONE_HUB_TAB_BUTTON}
          >
            <RailIcon name={tab.icon} size={22} color="currentColor" />
            <span className="max-w-full truncate">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export type AnnotationView = "markups" | "comments";

const ANNOTATION_VIEWS = [
  { id: "markups", label: "Marks" },
  { id: "comments", label: "Comments" },
] as const;

/** Marks | Comments, over the Annotations tab's list (Survey `.mobile-pdf-hub-views`). */
export function PhoneAnnotationViews({
  view,
  counts,
  onPick,
}: {
  view: AnnotationView;
  counts: Record<AnnotationView, number>;
  onPick: (view: AnnotationView) => void;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={rowRef} className="phone-annotation-views flex-none px-4 pt-2">
      <SheetSegmented
        kind="tab"
        ariaLabel="Annotations"
        value={view}
        options={ANNOTATION_VIEWS.map(({ id, label }) => ({
          value: id,
          label: (
            <>
              {label}
              {counts[id] > 0 ? <span className="ml-1.5 font-normal tabular-nums text-[var(--text-muted)]">{counts[id]}</span> : null}
            </>
          ),
        }))}
        onChange={(next: AnnotationView) => {
          if (rowRef.current) slideSheetTab(rowRef.current, ["markups", "comments"], view, next);
          onPick(next);
        }}
      />
    </div>
  );
}
