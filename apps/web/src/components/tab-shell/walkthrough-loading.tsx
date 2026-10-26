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
      <div className="flex h-[37px] shrink-0 items-center border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-4">
        <span className="truncate text-[12px] text-[var(--text-muted)]">{name} · Loading floor plan…</span>
      </div>
      <div className="relative mx-12 min-h-0 flex-1" data-loading-canvas>
        <div className="absolute inset-x-3 bottom-3 top-[49px]">
          {previewUrl ? (
            // Keep the first image on the same centre line as the real canvas.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt=""
              data-testid="pdf-first-page-preview"
              data-pdf-first-page-preview="true"
              fetchPriority="high"
              decoding="async"
              className="h-full w-full object-contain"
              onError={(event) => {
                event.currentTarget.hidden = true;
                onPreviewError?.();
              }}
            />
          ) : <div className={`${SHIMMER} mx-auto h-full max-w-[70%]`} />}
        </div>
      </div>
      <div className="h-[49px] shrink-0 border-t border-[var(--border-1)] bg-[var(--bg-chrome)]" aria-hidden="true" />
    </div>
  );
}
