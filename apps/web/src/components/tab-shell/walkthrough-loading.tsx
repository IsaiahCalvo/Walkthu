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
      className="viewer-editorial viewer-surfaces flex h-full flex-1 flex-col bg-[var(--bg-canvas)]"
    >
      {/* Clean chrome frame matching Survey (#445): keeps the 36px toolbar and
          48px side rails calm without pulsing skeleton blocks while a centered
          thin progress bar reports opening progress. */}
      <div className="flex h-9 shrink-0 items-center gap-3 border-b border-[var(--rule)] bg-[var(--bg-chrome)] px-3">
        <div className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--ink)]">
          {name}
          <span className="sr-only"> Loading floor plan…</span>
        </div>
      </div>

      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <div
          aria-hidden="true"
          className="flex w-12 shrink-0 flex-col border-r border-[var(--rule)] bg-[var(--bg-chrome)]"
        />

        <div className="relative flex flex-1 min-w-0 items-center justify-center p-6">
          <div
            data-testid="walkthrough-loading-progress"
            className="flex flex-col items-center gap-2.5 text-center"
          >
            <div
              role="progressbar"
              aria-label={`Opening ${name}, page 1`}
              className="viewer-loading-track"
            >
              <div className="viewer-loading-bar" />
            </div>
            <p className="text-[12px] font-medium text-[var(--ink-muted)]">
              Opening {name}, page 1…
            </p>
          </div>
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
        <div
          aria-hidden="true"
          className="flex w-12 shrink-0 flex-col border-l border-[var(--rule)] bg-[var(--bg-chrome)]"
        />
      </div>
    </div>
  );
}
