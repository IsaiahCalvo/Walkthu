"use client";

/**
 * Templates while its code loads (KAL-907): the loaded page's own boxes, so
 * nothing moves when it lands. The same page head (Survey's 71.5px, its
 * search held unseen), the list card with its 49px head row and the line
 * under it, grey 50px rows in it, the editor card beside it, and the Node
 * look card when the account already has a template (the loaded page picks
 * the first one and shows that third column).
 */
import { Skeleton, SkeletonBlock, skeletonWidth } from "@/components/skeleton/skeleton";
import { HomeSearchField } from "../home/home-search-field";
import {
  BUTTON_PRIMARY,
  LIST_CARD_HEAD,
  LIST_CARD_LIST,
  LIST_CARD_ROW,
  PAGE_CARD,
  PAGE_HEAD,
  PAGE_HEAD_ACTIONS,
  PAGE_HEAD_COUNT,
  PAGE_HEAD_TITLE,
  PAGE_TITLE,
} from "../home/home-control-classes";

const ROWS = 4;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const noop = () => {};

export function TemplatesSkeleton({ hasTemplates = false }: { hasTemplates?: boolean }) {
  return (
    <div
      className="flex min-h-full w-full flex-col"
      style={{ background: "var(--paper-deep)" }}
      data-testid="templates-skeleton"
    >
      <header className={`${PAGE_HEAD} max-sm:flex-wrap max-sm:gap-3 max-sm:px-3`}>
        <div className={`${PAGE_HEAD_TITLE} shrink`}>
          <h1 className={PAGE_TITLE}>Templates</h1>
          <div className={PAGE_HEAD_COUNT} data-testid="templates-skeleton-count">
            <Skeleton label="Loading templates…" className="flex items-center">
              <SkeletonBlock w={150} h={9} />
            </Skeleton>
          </div>
        </div>
        <div aria-hidden="true" className={`${PAGE_HEAD_ACTIONS} invisible max-sm:w-full max-sm:justify-start`}>
          <HomeSearchField label="Search templates" value="" onChange={noop} />
        </div>
      </header>
      <div className={`grid flex-1 items-stretch gap-2 px-2 pb-2 max-sm:px-0 ${hasTemplates ? "lg:grid-cols-[260px_minmax(0,1fr)_300px]" : "lg:grid-cols-[260px_minmax(0,1fr)]"}`}>
        <aside aria-hidden="true" className={`flex min-h-0 flex-col overflow-hidden p-2 ${PAGE_CARD}`}>
          <div className={LIST_CARD_HEAD} data-testid="templates-skeleton-head">
            <button type="button" tabIndex={-1} className={`${BUTTON_PRIMARY} invisible`}>
              <svg aria-hidden="true" viewBox="0 0 16 16" />
              New template
            </button>
          </div>
          <Skeleton label="Loading templates…" className={`${LIST_CARD_LIST} -mb-2`}>
            {range(ROWS).map((i) => (
              <div key={i} className={`${LIST_CARD_ROW} gap-[7px]`} data-testid="templates-skeleton-row">
                <SkeletonBlock w={skeletonWidth(i)} h={11} />
                <SkeletonBlock w={skeletonWidth(i + 4, 0.5)} h={10} />
              </div>
            ))}
          </Skeleton>
        </aside>
        <section aria-hidden="true" className={`min-w-0 overflow-hidden ${PAGE_CARD}`} />
        {hasTemplates ? (
          <aside
            aria-hidden="true"
            data-testid="templates-skeleton-appearance"
            className={`grid min-w-0 content-start gap-4 overflow-y-auto p-4 ${PAGE_CARD}`}
          />
        ) : null}
      </div>
    </div>
  );
}
