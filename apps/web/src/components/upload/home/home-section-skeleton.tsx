"use client";

/**
 * Projects, Library and Archive while Home's own answer is still on its way
 * (Templates has its own, templates-skeleton.tsx). Each is the loaded page's
 * boxes with that page's own grey rows, so a page picked early, or left open
 * last time, stands from the first frame (Survey's HubLoading).
 */
import type { CSSProperties } from "react";
import { ListRowsSkeleton, Skeleton, SkeletonBlock } from "@/components/skeleton/skeleton";
import { TryAgainButton } from "@/components/try-again-button";
import { TemplatesSkeleton } from "../templates/templates-skeleton";
import { ArchivePreviewSkeleton } from "./archive-preview-pane";
import {
  BUTTON,
  LABEL,
  LIST_CARD_HEAD,
  LIST_CARD_LIST,
  LIST_CARD_ROW,
  PAGE_CARD,
  PAGE_HEAD,
  PAGE_HEAD_ACTIONS,
  PAGE_HEAD_COUNT,
  PAGE_HEAD_TITLE,
  PAGE_TITLE,
  PHONE_HEAD,
  PHONE_HEAD_ACTIONS,
} from "./home-control-classes";
import { HomeSearchField } from "./home-search-field";
import { useHomePhone } from "./home-pointer";
import { DetailHeadPlaceholder, NewProjectButton, PlaceholderRows } from "./projects-panel-parts";
import type { HomeSection } from "./home-types";

const noop = () => {};

export type WaitingSection = Exclude<HomeSection, "home" | "settings">;

const WORDS: Record<WaitingSection, { title: string; count: string; failed: string }> = {
  projects: { title: "Projects", count: "Loading projects…", failed: "Couldn’t load your projects." },
  templates: { title: "Templates", count: "Loading templates…", failed: "Couldn’t load your templates." },
  library: { title: "My library", count: "Loading your library…", failed: "Couldn’t load your library." },
  archive: { title: "Archive", count: "Loading Archive…", failed: "Couldn’t load Archive." },
};

export function HomeSectionSkeleton({ section, wait, onRetry }: {
  section: WaitingSection;
  /** The wait before grey shows (home-skeleton.tsx). */
  wait?: CSSProperties;
  onRetry?: () => void;
}) {
  const phone = useHomePhone();
  if (section === "templates" && !onRetry) {
    return <main className="h-full min-h-0 flex-1 overflow-y-auto"><TemplatesSkeleton /></main>;
  }
  const words = WORDS[section];
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--paper-deep)]" data-testid={`home-skeleton-${section}`}>
      <header className={`${PAGE_HEAD} ${PHONE_HEAD}`}>
        {/* A phone's header row above has the title. */}
        <div className={`${PAGE_HEAD_TITLE} shrink-0 phone:hidden`}>
          <h1 className={PAGE_TITLE}>{words.title}</h1>
          <div className={`${PAGE_HEAD_COUNT} ${onRetry ? "invisible" : ""}`}>
            <Skeleton label={words.count} className="flex items-center" style={wait}><SkeletonBlock w={60} h={9} /></Skeleton>
          </div>
        </div>
        {section === "library" ? null : (
          <div aria-hidden="true" className={`${PAGE_HEAD_ACTIONS} invisible ${PHONE_HEAD_ACTIONS}`}>
            <HomeSearchField shortcut label={words.title} value="" onChange={noop} />
          </div>
        )}
      </header>
      {onRetry ? (
        <div className="flex min-h-0 flex-1 flex-col px-2 pb-2 phone:px-2.5 phone:pb-2.5 phone:pt-2">
          <div className={`flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-5 text-center text-[13px] text-[var(--text-secondary)] ${PAGE_CARD}`}>
            <p role="alert">{words.failed}</p>
            <TryAgainButton className={BUTTON} onAgain={onRetry} />
          </div>
        </div>
      ) : section === "projects" ? (
        <div aria-hidden="true" className="grid min-h-0 flex-1 gap-2 px-2 pb-2 desk:grid-cols-[260px_minmax(0,1fr)] phone:px-2.5 phone:pb-2.5 phone:pt-2">
          <div className={`flex min-h-0 flex-col overflow-hidden p-2 ${PAGE_CARD} phone:p-0`}>
            <div className={`${LIST_CARD_HEAD} invisible shrink-0 phone:hidden`} inert><NewProjectButton onClick={noop} /></div>
            <div className={`${LIST_CARD_LIST} -mb-2 min-h-0 flex-1 overflow-hidden phone:m-0 phone:border-t-0`} style={wait}>
              <PlaceholderRows count={6} rowClass={LIST_CARD_ROW} label={words.count} />
            </div>
          </div>
          <div className={`min-h-0 min-w-0 overflow-hidden ${PAGE_CARD} phone:hidden`}><DetailHeadPlaceholder /></div>
        </div>
      ) : section === "library" ? (
        <div aria-hidden="true" className="min-h-0 flex-1 overflow-hidden px-2 pb-2 phone:px-2.5 phone:pb-2.5 phone:pt-2">
          <div className={`overflow-hidden ${PAGE_CARD}`}>
            <div className="flex h-[38px] items-center pl-3.5 pt-2.5"><span className={LABEL}>Categories</span></div>
            <ListRowsSkeleton rows={6} secondLine={false} label={words.count} className="[&_.sk-list-row]:px-3.5!" />
          </div>
        </div>
      ) : (
        <div aria-hidden="true" className="flex min-h-0 flex-1 flex-col px-2 pb-2 phone:px-2.5 phone:pb-2.5 phone:pt-2">
          <div
            className={`grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] overflow-hidden ${PAGE_CARD}`}
            style={{ gridTemplateColumns: phone ? "minmax(0, 1fr)" : "minmax(0, 2.2fr) minmax(0, 1fr)" }}
          >
            <div className="min-h-0 min-w-0 overflow-hidden border-r border-r-[var(--rule)] phone:border-r-0">
              <ListRowsSkeleton rows={5} secondLine={false} label={words.count} className="[&_.sk-list-row]:px-3!" />
            </div>
            <ArchivePreviewSkeleton />
          </div>
        </div>
      )}
    </main>
  );
}
