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
import { Skeleton, SkeletonBlock, skeletonWidth } from "@/components/skeleton/skeleton";
import {
  DOCUMENT_EXPORT,
  LEDGER_HEAD,
  DOCUMENT_ROW, DOCUMENT_PICTURE, DOCUMENT_FILE,
  ledgerGridClass,
  PAGE_CARD,
  DOCUMENT_HEAD,
  DOCUMENT_TITLE_ROW,
  DOCUMENT_COUNT,
  DOCUMENT_ACTIONS,
  DOCUMENT_BUTTONS,
  DOCUMENT_NEW,
  PAGE_TITLE,
} from "./home-control-classes";
import { HomeSearchField } from "./home-search-field";
import { EditorialSidebar } from "./home-sidebar";
import { useHomePhone } from "./home-pointer";
import { ROW_PICTURE_HEIGHT } from "../walkthrough-thumbnail";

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

export function HomeSkeleton({ preview: previewWanted = true }: { preview?: boolean }) {
  // The Preview shows beside the list on a desktop, as on the loaded
  // screen, and the rows take the columns they will have; a card too narrow
  // for it drops it by the same container query (globals.css home-docs).
  const preview = !useHomePhone() && previewWanted;
  return (
    <div className="flex h-full min-h-0 phone:flex-col" data-testid="home-skeleton">
      <EditorialSidebar
        section="home"
        onChange={() => {}}
        templateCount={0}
        walkthroughCount={0}
        loading
      />
      <main
        data-home-docs=""
        className="relative flex min-h-0 w-full flex-1 flex-col"
        style={{ background: "var(--paper-deep)" }}
      >
        <header
          className={DOCUMENT_HEAD}
        >
          <div className={DOCUMENT_TITLE_ROW}>
            <h1 className={`${PAGE_TITLE} phone:text-[22px]`}>Documents</h1>
            <div className={DOCUMENT_COUNT} data-testid="home-skeleton-count">
              <Skeleton label="Loading documents…" className="flex items-center">
                <SkeletonBlock w={78} h={9} />
              </Skeleton>
            </div>
          </div>
          {/* The loaded head's own controls, unseen, so the head is its height. */}
          <div aria-hidden="true" className={`${DOCUMENT_ACTIONS} invisible`} data-testid="home-skeleton-actions">
            <HomeSearchField documents label="Search documents" value="" onChange={noop} />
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
          aria-hidden="true"
          className={`mx-2 mb-2 grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden ${PAGE_CARD} phone:mx-2.5 phone:my-2 phone:rounded-[10px] ${
            preview ? "desk:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]" : ""
          }`}
          data-home-card=""
          data-testid="home-skeleton-card"
        >
          <Skeleton label="Loading documents…" className="home-ledger-scroll min-h-0 min-w-0 overflow-hidden">
            <div className={`${LEDGER_HEAD} ${ledgerGridClass(preview)} phone:hidden`} data-testid="home-skeleton-head">
              <span />
              <span />
              <Line className="px-[14px]" w={22} h={8} />
              <Line className="home-col-project pr-3" w={40} h={8} />
              <Line className="home-col-edited" w={52} h={8} />
              <Line className="home-col-size" w={22} h={8} />
              <span />
            </div>
            {range(ROWS).map((i) => (
              <div key={i} className={`${DOCUMENT_ROW} ${ledgerGridClass(preview)}`} data-testid="home-skeleton-row">
                <span className="px-2 empty:px-0 phone:px-0" />
                <span className={DOCUMENT_PICTURE}>
                  <SkeletonBlock w={23} h={ROW_PICTURE_HEIGHT} paper />
                </span>
                <span className={DOCUMENT_FILE}>
                  <Line className="text-[13px] font-semibold" w={skeletonWidth(i)} h={11} />
                  <Line className="hidden text-[12px] leading-[1.4] phone:block" w={skeletonWidth(i + 3, 0.6)} />
                </span>
                <span className="home-col-project min-w-0 py-3 pr-3 text-[12px]">
                  <Line w={skeletonWidth(i + 5, 0.7)} />
                </span>
                <span className="home-col-edited min-w-0 py-[10px] text-[11px] leading-[1.35]">
                  <Line w={44} h={8} />
                  <Line w={64} h={8} />
                </span>
                <span className="home-col-size min-w-0 py-3 text-[11px]">
                  <Line w={36} h={8} />
                </span>
                <span className="phone:hidden" />
              </div>
            ))}
          </Skeleton>
          {preview ? (
            <aside
              className="box-border flex h-full min-h-0 flex-col overflow-hidden border-l p-[18px] phone:hidden"
              style={{ borderColor: "var(--rule)" }}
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
              <div className="min-h-0 flex-1" />
              {/* The loaded footer's boxes: Open file, then Share and ⋯. */}
              <div className="mt-3.5 flex h-7 flex-none gap-2" data-testid="home-skeleton-preview-footer">
                <span className="min-w-0 flex-1"><SkeletonBlock w="100%" h={28} style={{ borderRadius: 6 }} /></span>
                <SkeletonBlock w={28} h={28} style={{ borderRadius: 6 }} />
                <SkeletonBlock w={28} h={28} style={{ borderRadius: 6 }} />
              </div>
              {/* The loaded pane's hint line, unseen, so the footer sits where it will. */}
              <p aria-hidden="true" className="invisible mt-2 flex-none text-center text-[11px] pointer-coarse:hidden">
                Double-click a row to open it
              </p>
            </aside>
          ) : null}
        </section>
      </main>
    </div>
  );
}
