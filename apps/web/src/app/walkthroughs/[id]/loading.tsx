// Plan 02-06 FIX 3: Next 16 route-segment loading skeleton.
//
// Per node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/loading.md
// (lines 78, 88), this default export is automatically wrapped in a <Suspense>
// boundary around page.tsx (and any nested layouts/pages), so the skeleton
// renders the moment the user navigates to /walkthroughs/<id> and is swapped
// out as soon as the page RSC's data fetches resolve.
//
// Mirrors the WalkthroughViewer's structure so the layout doesn't shift on
// hydration: top bar shimmer, floor rail shimmer, canvas shimmer.

const SHIMMER = "animate-pulse rounded bg-[var(--bg-elev-1)]";

export default function WalkthroughLoading() {
  return (
    <div
      data-testid="walkthrough-loading"
      aria-busy="true"
      aria-label="Loading walkthrough"
      className="viewer-editorial flex h-full flex-1 flex-col bg-[var(--bg-canvas)]"
    >
      {/* Top bar shimmer — title + meta line */}
      <div className="flex items-center justify-between border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className={`${SHIMMER} h-5 w-[260px] max-w-full`} />
          <div className={`${SHIMMER} mt-2 h-3 w-[180px] max-w-full`} />
        </div>
        <div className={`${SHIMMER} h-8 w-[88px]`} />
      </div>

      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* Floor rail shimmer — 3 placeholder rows */}
        <aside className="w-[200px] shrink-0 border-r border-[var(--border-1)] bg-[var(--bg-chrome)] p-3">
          <div className={`${SHIMMER} h-4 w-[120px]`} />
          <div className="mt-4 space-y-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="rounded-[2px] border border-[var(--border-1)] p-2"
              >
                <div className={`${SHIMMER} aspect-[4/3] w-full`} />
                <div className={`${SHIMMER} mt-2 h-3 w-[110px]`} />
                <div className={`${SHIMMER} mt-1 h-3 w-[60px]`} />
              </div>
            ))}
          </div>
        </aside>

        {/* Canvas shimmer — one large rectangle */}
        <div className="flex-1 min-w-0 p-6">
          <div className={`${SHIMMER} h-[60vh] w-full`} />
        </div>
      </div>
    </div>
  );
}
