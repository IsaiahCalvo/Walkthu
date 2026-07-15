const SHIMMER = "animate-pulse rounded bg-[var(--bg-elev-1)]";

export function WalkthroughLoading({
  name = "Walkthrough",
  previewUrl,
  onPreviewError,
}: {
  name?: string;
  previewUrl?: string;
  onPreviewError?: () => void;
}) {
  return (
    <div
      data-testid="walkthrough-viewer"
      data-loading="true"
      aria-busy="true"
      aria-label="Loading walkthrough"
      className="viewer-editorial flex h-full flex-1 flex-col bg-[var(--bg-canvas)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-medium text-[var(--text-primary)]">
            {name}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-muted)]">
            Loading floor plan…
          </div>
        </div>
        <div className={`${SHIMMER} h-8 w-[88px]`} />
      </div>

      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <aside className="w-[200px] shrink-0 border-r border-[var(--border-1)] bg-[var(--bg-chrome)] p-3">
          <div className={`${SHIMMER} h-4 w-[120px]`} />
          <div className="mt-4 space-y-3">
            {[0, 1, 2].map((index) => (
              <div
                key={index}
                className="rounded-[2px] border border-[var(--border-1)] p-2"
              >
                <div className={`${SHIMMER} aspect-[4/3] w-full`} />
                <div className={`${SHIMMER} mt-2 h-3 w-[110px]`} />
                <div className={`${SHIMMER} mt-1 h-3 w-[60px]`} />
              </div>
            ))}
          </div>
        </aside>

        <div className="relative flex-1 min-w-0 p-6">
          <div className={`${SHIMMER} h-[60vh] w-full`} />
          {previewUrl ? (
            // A direct same-origin image preserves the already-fetched private
            // response across the bootstrap-to-PDF.js handoff.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt=""
              data-testid="pdf-first-page-preview"
              data-pdf-first-page-preview="true"
              fetchPriority="high"
              decoding="async"
              className="absolute inset-6 h-[60vh] w-[calc(100%-3rem)] bg-[var(--bg-canvas)] object-contain"
              onError={(event) => {
                event.currentTarget.hidden = true;
                onPreviewError?.();
              }}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
