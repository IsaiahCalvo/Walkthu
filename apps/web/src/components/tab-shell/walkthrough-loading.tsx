// Raised grey on the panel and the ground alike.
const SHIMMER = "animate-pulse rounded bg-[var(--bg-elev-2)]";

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
      {/* The plan screen's own frame (KAL-809): the 36px tool bar, the
          48px icon strips either side and the ground round the page, so
          nothing jumps when the plan arrives. */}
      <div className="flex h-9 shrink-0 items-center gap-3 border-b border-[var(--rule)] bg-[var(--bg-chrome)] px-3">
        <div className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--ink)]">
          {name}
          <span className="ml-2 text-[12px] font-normal text-[var(--ink-muted)]">Loading floor plan…</span>
        </div>
        <div className={`${SHIMMER} h-6 w-[180px]`} />
        <div className="flex-1" />
      </div>

      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <StripSkeleton count={6} side="left" />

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
        <StripSkeleton count={4} side="right" />
      </div>
    </div>
  );
}

function StripSkeleton({ count, side }: { count: number; side: "left" | "right" }) {
  return (
    <div
      aria-hidden="true"
      className={`flex w-12 shrink-0 flex-col items-center gap-1 bg-[var(--bg-chrome)] p-2 ${
        side === "left" ? "border-r" : "border-l"
      } border-[var(--rule)]`}
    >
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex h-10 items-center justify-center">
          <div className={`${SHIMMER} h-5 w-5`} />
        </div>
      ))}
    </div>
  );
}
