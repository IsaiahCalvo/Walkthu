/**
 * Home's first load (Survey's HubLoading, KAL-850). The real side menu and
 * page title are up at once; the count, the controls and the list hold their
 * room with still skeleton blocks shaped like the real rows, after a 300ms
 * wait, so nothing moves when the walkthroughs land and a fast load shows
 * nothing at all.
 */
import { Skeleton, SkeletonBlock, skeletonWidth } from "@/components/skeleton/skeleton";
import { LIST_COLUMNS, PAGE_CARD, PAGE_TITLE } from "./home-control-classes";
import { EditorialSidebar } from "./home-sidebar";

const ROWS = 7;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export function HomeSkeleton() {
  return (
    <div className="flex h-full min-h-0 max-sm:flex-col" data-testid="home-skeleton">
      <EditorialSidebar
        section="home"
        onChange={() => {}}
        templateCount={0}
        walkthroughCount={0}
        loading
      />
      <main
        className="flex min-h-0 w-full flex-1 flex-col"
        style={{ background: "var(--paper-deep)" }}
      >
        <header className="flex shrink-0 items-start justify-between gap-4 px-[18px] pb-3 pt-4 max-sm:flex-wrap max-sm:gap-3 max-sm:px-3">
          <div className="min-w-0">
            <h1 className={PAGE_TITLE}>Walkthroughs</h1>
            {/* The count's line keeps its 12px/1.4 height. */}
            <div className="mt-2 flex h-[17px] items-center">
              <Skeleton label="Loading walkthroughs…" className="flex items-center">
                <SkeletonBlock w={78} h={9} />
              </Skeleton>
            </div>
          </div>
          {/* The search field and buttons' room, invisible as in Survey. */}
          <div aria-hidden="true" className="flex h-7 items-center gap-[5px] max-sm:w-full pointer-coarse:h-9">
            <span className="block h-full w-[240px] max-sm:w-full" />
          </div>
        </header>
        <section
          aria-hidden="true"
          className={`mx-2 mb-2 flex min-h-0 flex-1 flex-col overflow-hidden ${PAGE_CARD} max-sm:mx-0 max-sm:mb-0 max-sm:rounded-none max-sm:border-x-0`}
        >
          <Skeleton label="Loading walkthroughs…" className="flex min-h-0 flex-1 flex-col">
            <div className="flex h-10 shrink-0 items-center gap-1.5 px-2.5 pointer-coarse:h-[52px]">
              {[34, 58, 46, 52].map((w) => (
                <SkeletonBlock key={w} w={w} h={9} style={{ margin: "0 8px" }} />
              ))}
            </div>
            <div
              className={`grid h-[41px] shrink-0 items-center border-y max-sm:hidden ${LIST_COLUMNS}`}
              style={{ borderColor: "var(--rule)" }}
            >
              <span />
              <span className="px-3"><SkeletonBlock w={30} h={8} /></span>
              <SkeletonBlock w={36} h={8} />
              <SkeletonBlock w={32} h={8} />
              <SkeletonBlock w={32} h={8} />
              <SkeletonBlock w={28} h={8} />
              <SkeletonBlock w={52} h={8} />
              <span />
            </div>
            <div className="grid divide-y divide-[var(--rule)] border-b" style={{ borderColor: "var(--rule)" }}>
              {range(ROWS).map((i) => (
                <div key={i} className={`grid h-[62px] items-center ${LIST_COLUMNS}`}>
                  <div
                    className="h-full border-r"
                    style={{ background: "var(--paper-deep)", borderColor: "var(--rule)" }}
                  />
                  <div className="flex min-w-0 flex-col gap-[7px] px-3">
                    <SkeletonBlock w={skeletonWidth(i)} h={11} />
                    <SkeletonBlock w={skeletonWidth(i + 3, 0.6)} h={9} className="max-sm:hidden" />
                  </div>
                  <span className="flex items-center gap-1.5 max-sm:hidden">
                    <SkeletonBlock w={6} h={6} round />
                    <SkeletonBlock w={44} h={9} />
                  </span>
                  <SkeletonBlock w={14} h={9} className="max-sm:hidden" />
                  <SkeletonBlock w={14} h={9} className="max-sm:hidden" />
                  <SkeletonBlock w={14} h={9} className="max-sm:hidden" />
                  <SkeletonBlock w={56} h={9} className="max-sm:hidden" />
                  <span />
                </div>
              ))}
            </div>
          </Skeleton>
        </section>
      </main>
    </div>
  );
}
