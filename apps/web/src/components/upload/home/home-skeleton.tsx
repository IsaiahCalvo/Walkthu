"use client";

/**
 * Home's first load (Survey's HubLoading, KAL-850, KAL-907). The real side
 * menu and page title are up at once; the count, the list and the Preview
 * hold their room with still skeleton blocks after a 300ms wait, so a fast
 * load shows nothing. Every box here is the loaded screen's own: the same
 * head (its 22px count band and the same 28px controls), the same sticky
 * column heads, rows of the same height on the same columns, and the
 * Preview at the same width, so nothing moves when the documents land.
 */
import { useEffect, useRef, useState } from "react";
import { QUIET_LOADING_CONTINUITY_MS, resolveQuietLoadingDelay } from "@/components/skeleton/quiet-loading";
import { Skeleton, SkeletonBlock, skeletonWidth } from "@/components/skeleton/skeleton";
import {
  BUTTON,
  DOCUMENT_EXPORT,
  LEDGER_HEAD,
  PHONE_PANEL,
  DOCUMENT_ROW_BUTTON, DOCUMENT_ROW_GRID, DOCUMENT_PICTURE, DOCUMENT_FILE,
  PAGE_CARD,
  DOCUMENT_HEAD,
  DOCUMENT_TITLE_ROW,
  DOCUMENT_COUNT,
  DOCUMENT_ACTIONS,
  DOCUMENT_BUTTONS,
  DOCUMENT_NEW,
  PAGE_TITLE,
} from "./home-control-classes";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { askedView, askForView, homeSectionAt } from "./early-pick";
import { HomeSearchField } from "./home-search-field";
import { HomeSectionSkeleton } from "./home-section-skeleton";
import type { HomeSection } from "./home-types";
import { PENDING_VIEW_COUNTS, type HomeView } from "./home-views";
import { EditorialSidebar } from "./home-sidebar";
import { PHONE_ROW_PICTURE } from "../row-picture-height";
import { useHomePhone } from "./home-pointer";
import { DENSITY_ROW, homeLedgerColumns, useContentWidth, useHomeColumns, useHomeDensity, type LedgerColumns } from "./home-columns";
import { TryAgainButton } from "@/components/try-again-button";

const ROWS = 7;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const noop = () => {};

/** A line of text's room (its font and line height), with a block in it. */
function Line({ className = "", w, h = 9 }: { className?: string; w: number | string; h?: number }) {
  return (
    <span className={`relative block ${className}`}>
      {" "}
      <SkeletonBlock w={w} h={h} className="absolute left-0 top-1/2 -translate-y-1/2" />
    </span>
  );
}

// The skeleton can be drawn twice in a row: while the account check runs
// (tab-shell/home-boot.tsx), then by the Home route while its list loads. They count as
// one wait, so the grey rows never blink off and fade in again.
let skeletonsUp = 0;
let firstUpAt = 0;
let lastGoneAt = Number.NEGATIVE_INFINITY;

function useSkeletonDelay(): { animationDelay: string } | undefined {
  const [delay] = useState(() => {
    const now = performance.now();
    if (skeletonsUp > 0 || now - lastGoneAt < QUIET_LOADING_CONTINUITY_MS) {
      return resolveQuietLoadingDelay({ startedAtMs: firstUpAt, nowMs: now });
    }
    firstUpAt = now;
    return null;
  });
  useEffect(() => {
    skeletonsUp += 1;
    return () => {
      skeletonsUp -= 1;
      lastGoneAt = performance.now();
    };
  }, []);
  return delay === null ? undefined : { animationDelay: `${delay}ms` };
}

/** Home with no account keeps its page itself; signed in it is in the address. */
type HomePage = { section: HomeSection; onSection: (section: HomeSection) => void };

/** The page on screen and a press on another, while Home loads: the menu
 * takes the press at once and Home opens on it (Survey's HubLoading). */
function useEarlyPick(own?: HomePage, onRetry?: () => void) {
  const pathname = usePathname() ?? "/";
  const params = useSearchParams() ?? new URLSearchParams();
  const router = useRouter();
  const [view, setView] = useState<HomeView>(askedView);
  const at = own ? own.section : homeSectionAt(pathname, params);
  // Settings is a window over a page; Documents stands behind it.
  const section = at === "settings" ? "home" : at;
  return {
    section,
    view,
    pickView: (next: HomeView) => {
      askForView(next);
      setView(next);
    },
    pick: (next: HomeSection) => {
      if (own) own.onSection(next);
      else if (next !== at) router.replace(next === "home" ? "/" : `/?section=${next}`, { scroll: false });
      onRetry?.();
    },
  };
}

/** With `onRetry` the list could not be read: the menu and the title stay, as
 * in Survey, and only the list's box says so (KAL-1018). */
export function HomeSkeleton({ preview: previewWanted = true, onRetry, page }: { preview?: boolean; onRetry?: () => void; page?: HomePage }) {
  const wait = useSkeletonDelay();
  const { section, view, pick, pickView } = useEarlyPick(page, onRetry);
  // The Preview shows beside the list on a desktop, as on the loaded
  // screen, and the rows take the columns they will have; a card too narrow
  // for it drops it by the same container query (globals.css home-docs).
  const preview = !useHomePhone() && previewWanted && !onRetry;
  // The saved list size and columns (KAL-907 round 4), measured on the same
  // scroll box as the loaded list, so the rows land where these stand.
  const [density] = useHomeDensity();
  const [shown] = useHomeColumns();
  const listRef = useRef<HTMLDivElement>(null);
  const width = useContentWidth(listRef);
  const rowDensity = density === "tiles" ? "medium" : density;
  const row = DENSITY_ROW[rowDensity];
  const columns = homeLedgerColumns({ width, shown, thumb: row.thumb });
  return (
    <div className="flex h-full min-h-0 phone:flex-col" data-testid="home-skeleton">
      <EditorialSidebar
        section={section}
        onChange={pick}
        templateCount={0}
        walkthroughCount={0}
        documentsNav={{ view, counts: PENDING_VIEW_COUNTS, onView: pickView }}
        loading
      />
      {section !== "home" ? <HomeSectionSkeleton section={section} wait={wait} onRetry={onRetry} /> : (
      <main
        data-home-docs=""
        className="relative flex min-h-0 w-full flex-1 flex-col"
        style={{ background: "var(--paper-deep)" }}
      >
        <header
          className={DOCUMENT_HEAD}
        >
          {/* On a phone the header row above has the title and count. */}
          <div className={`${DOCUMENT_TITLE_ROW} phone:hidden`}>
            <h1 className={PAGE_TITLE}>Documents</h1>
            <div className={`${DOCUMENT_COUNT} ${onRetry ? "invisible" : ""}`} data-testid="home-skeleton-count">
              <Skeleton label="Loading documents…" className="flex items-center" style={wait}>
                <SkeletonBlock w={46} h={9} />
              </Skeleton>
              {/* Filter and Select's 24px boxes, glyph-sized blocks in them. */}
              <span aria-hidden="true" className="sk inline-flex items-center gap-2.5" style={wait} data-testid="home-skeleton-count-buttons">
                <span className="inline-grid h-6 w-6 place-items-center"><SkeletonBlock w={14} h={14} /></span>
                <span className="inline-grid h-6 w-6 place-items-center"><SkeletonBlock w={16} h={16} /></span>
              </span>
            </div>
          </div>
          {/* The loaded head's own controls, unseen, so the head is its height. */}
          <div aria-hidden="true" className={`${DOCUMENT_ACTIONS} invisible`} data-testid="home-skeleton-actions">
            <HomeSearchField shortcut label="Search documents" value="" onChange={noop} />
            <div className={DOCUMENT_BUTTONS}>
              <button type="button" tabIndex={-1} className={DOCUMENT_EXPORT}><svg aria-hidden="true" /><span className="desk:[@media(max-width:1099px)]:hidden">Export list</span></button>
              <button type="button" tabIndex={-1} className={DOCUMENT_NEW}>
                <svg aria-hidden="true" viewBox="0 0 16 16" />
                New / Import
              </button>
            </div>
          </div>
        </header>
        <section
          aria-hidden={onRetry ? undefined : true}
          className={`home-card-glide relative mx-2 mb-2 grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden ${PAGE_CARD} ${PHONE_PANEL} ${
            preview ? "desk:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]" : ""
          }`}
          data-home-card=""
          data-testid="home-skeleton-card"
        >
          <div ref={listRef} className={`home-ledger-scroll min-h-0 min-w-0 overflow-hidden ${preview ? "border-r border-r-[var(--rule)] phone:border-r-0" : ""}`}>
            {onRetry ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 px-5 text-center text-[13px] text-[var(--text-secondary)]">
                <p role="alert">Couldn’t load your documents.</p>
                <TryAgainButton className={BUTTON} onAgain={onRetry} />
              </div>
            ) : <Skeleton label="Loading documents…" style={wait}>
              {density === "tiles" ? <SkeletonTiles /> : <SkeletonList columns={columns} density={rowDensity} />}
            </Skeleton>}
          </div>
          {preview ? (
            <aside
              // Waits with the rows: a grey Preview beside an empty list looked broken.
              className="sk box-border flex h-full min-h-0 flex-col overflow-hidden p-[18px] phone:hidden"
              style={wait}
              data-home-pane=""
              data-testid="home-skeleton-preview"
            >
              <div className="flex h-6 flex-none items-center">
                <SkeletonBlock w={46} h={8} />
              </div>
              <div className="mt-2.5 flex-none text-[15px] font-bold">
                <Line w="60%" h={12} />
              </div>
              <div className="mt-1 h-[17px] flex-none">
                <Line className="text-[12px] leading-[1.4]" w="40%" />
              </div>
              <div className="mt-3.5 flex max-h-[360px] min-h-0 shrink flex-col">
                <div className="min-h-0 w-full shrink" style={{ aspectRatio: "612 / 792" }}>
                  <SkeletonBlock w="100%" h="100%" paper />
                </div>
              </div>
              {/* The loaded facts: Last edited, Created, Last opened, Labels. */}
              <div className="mt-3.5 grid flex-none gap-2.5" data-testid="home-skeleton-preview-facts">
                {[56, 44, 60, 38].map((w, i) => (
                  <div key={i} className="min-w-0">
                    <Line className="text-[11px] leading-[1.4]" w={w} h={8} />
                    <Line className="mt-[3px] text-[12px] leading-normal" w={i === 3 ? 64 : 80} h={8} />
                  </div>
                ))}
              </div>
              <div className="min-h-0 flex-1" />
              {/* The loaded footer's boxes: Open file, then Share and Download. */}
              <div className="mt-3.5 flex h-7 flex-none gap-2" data-testid="home-skeleton-preview-footer">
                <span className="min-w-0 flex-1"><SkeletonBlock w="100%" h={28} style={{ borderRadius: 6 }} /></span>
                <SkeletonBlock w={28} h={28} style={{ borderRadius: 6 }} />
                <SkeletonBlock w={28} h={28} style={{ borderRadius: 6 }} />
              </div>
              {/* The loaded pane's hint line, unseen, so the footer sits where it will. */}
              <p aria-hidden="true" className="invisible mt-2 flex-none text-center text-[11px] pointer-coarse:hidden">
                Double-click a row or press Enter to open it
              </p>
            </aside>
          ) : null}
        </section>
      </main>
      )}
    </div>
  );
}

const HEAD_WIDTH: Record<LedgerColumns["keys"][number], number> = {
  project: 40, opened: 56, created: 44, edited: 52, size: 22, labels: 34,
};

/** The list's heads and rows as the loaded list draws them: the same grid,
 * the same padding for the list size, a block where each cell's words go. */
function SkeletonList({ columns, density }: { columns: LedgerColumns; density: keyof typeof DENSITY_ROW }) {
  const row = DENSITY_ROW[density];
  const pictureHeight = useHomePhone() ? PHONE_ROW_PICTURE.height : row.thumb;
  return (
    <>
      <div className={`${LEDGER_HEAD} grid items-center phone:hidden`} style={{ gridTemplateColumns: columns.template }} data-testid="home-skeleton-head">
        <span />
        <span />
        <Line className="px-[14px]" w={22} h={8} />
        {columns.keys.map((key) => <Line key={key} className="pr-2" w={HEAD_WIDTH[key]} h={8} />)}
        <span />
      </div>
      {range(ROWS).map((i) => (
        <div key={i} className={`grid ${DOCUMENT_ROW_GRID}`} style={{ gridTemplateColumns: columns.template }} data-testid="home-skeleton-row" data-density={density}>
          <div className={`col-span-full row-start-1 grid grid-cols-subgrid items-center ${DOCUMENT_ROW_BUTTON}`} style={{ minHeight: density === "large" ? row.height : undefined }}>
            <span className="px-2 empty:px-0 phone:px-0" />
            <span className={DOCUMENT_PICTURE}>
              <SkeletonBlock w={Math.round(pictureHeight * 0.77)} h={pictureHeight} paper />
            </span>
            <span className={DOCUMENT_FILE} style={{ paddingTop: row.pad, paddingBottom: row.pad }}>
              <Line className="text-[13px] font-semibold leading-[1.2]" w={skeletonWidth(i)} h={11} />
              <Line className="hidden text-[12px] leading-[1.4] phone:block" w={skeletonWidth(i + 3, 0.6)} />
            </span>
            {columns.keys.map((key) => key === "edited" && density !== "compact" ? (
              <span key={key} className="min-w-0 py-1.5 text-[11px] leading-[1.35] phone:hidden">
                <Line w={44} h={8} />
                <Line w={64} h={8} />
              </span>
            ) : key === "labels" ? (
              <span key={key} className="flex h-[26px] min-w-0 items-center pr-2 phone:hidden" />
            ) : (
              <span key={key} className="min-w-0 pr-2 text-[11px] phone:hidden">
                <Line w={key === "project" ? skeletonWidth(i + 5, 0.7) : 40} h={8} />
              </span>
            ))}
            <span className="phone:hidden" />
          </div>
        </div>
      ))}
    </>
  );
}

/** Tiles' cards while the list loads: the 150px picture and two lines. */
function SkeletonTiles() {
  return (
    <>
      <div className={`${LEDGER_HEAD} grid items-center phone:hidden`} style={{ gridTemplateColumns: "minmax(0, 1fr) 36px" }} data-testid="home-skeleton-head">
        <Line className="px-[14px]" w={180} h={8} />
        <span />
      </div>
      <div className="home-tiles" data-testid="home-skeleton-tiles">
        {range(6).map((i) => (
          <div key={i} className="home-tile">
            <span className="home-tile__thumb"><SkeletonBlock w="100%" h="100%" paper /></span>
            <span className="home-tile__foot">
              <span className="home-tile__text">
                <Line className="text-[12px] leading-[1.4]" w={skeletonWidth(i)} h={10} />
                <Line className="mt-0.5 text-[11px] leading-[1.4]" w={skeletonWidth(i + 2, 0.6)} h={8} />
              </span>
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
