// Root route-segment loading skeleton (see
// node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/loading.md).
// Home's page.tsx awaits the walkthrough-list RPC + templates before it can
// render anything; without this boundary a cold load or an un-cached return
// from a walkthrough tab shows a blank content area until that resolves.
// /walkthroughs/[id] keeps its own closer loading.tsx.

const SHIMMER = "animate-pulse rounded bg-[var(--bg-elev-1)]";

export default function RootLoading() {
  return (
    <div
      data-testid="root-loading"
      aria-busy="true"
      aria-label="Loading"
      className="viewer-editorial h-full flex-1 overflow-hidden bg-[var(--bg-canvas)]"
    >
      <div className="mx-auto w-full max-w-6xl px-5 py-6 sm:py-8">
        {/* Header shimmer — title + action */}
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <div className={`${SHIMMER} h-6 w-[220px] max-w-full`} />
            <div className={`${SHIMMER} mt-2 h-3.5 w-[150px] max-w-full`} />
          </div>
          <div className={`${SHIMMER} h-9 w-[130px]`} />
        </div>

        {/* Card grid shimmer */}
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-4"
            >
              <div className={`${SHIMMER} aspect-[4/3] w-full`} />
              <div className={`${SHIMMER} mt-3 h-4 w-[70%]`} />
              <div className={`${SHIMMER} mt-2 h-3 w-[45%]`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
