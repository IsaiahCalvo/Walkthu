const SHIMMER = "animate-pulse rounded bg-[var(--bg-elev-1)]";

export default function AppLoading() {
  return (
    <div
      data-testid="app-loading"
      aria-busy="true"
      aria-label="Loading workspace"
      className="flex h-full min-h-0 bg-[var(--bg-canvas)]"
    >
      <aside className="w-[220px] shrink-0 border-r border-[var(--border-1)] bg-[var(--bg-chrome)] p-5">
        <div className={`${SHIMMER} h-3 w-20`} />
        <div className="mt-7 space-y-5">
          <div className={`${SHIMMER} h-4 w-28`} />
          <div className={`${SHIMMER} h-4 w-24`} />
          <div className={`${SHIMMER} h-4 w-20`} />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-10 py-10">
        <div className={`${SHIMMER} h-3 w-32`} />
        <div className={`${SHIMMER} mt-4 h-11 w-72 max-w-full`} />
        <div className={`${SHIMMER} mt-4 h-4 w-[440px] max-w-full`} />
        <div className="mt-10 space-y-3">
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              className={`${SHIMMER} h-20 w-full max-w-[960px]`}
            />
          ))}
        </div>
      </main>
    </div>
  );
}
