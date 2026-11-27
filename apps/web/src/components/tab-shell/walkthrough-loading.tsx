import { openingLabel } from "./opening-label";
import "./walkthrough-loading.css";

export function WalkthroughLoading({
  name = "Walkthrough",
  previewUrl,
  onPreviewError,
  chrome = "full",
}: {
  name?: string;
  previewUrl?: string;
  onPreviewError?: () => void;
  /** `page` covers only the page well so real toolbars stay visible. */
  chrome?: "full" | "page";
}) {
  const label = openingLabel(name, 1);
  const well = (
    <div className="relative min-h-0 flex-1">
      <div className="quiet-opening" data-testid="opening-progress">
        <div className="quiet-opening__bar" aria-hidden="true" />
        <div className="quiet-opening__text">{label}</div>
      </div>
      {previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={previewUrl}
          alt=""
          data-testid="pdf-first-page-preview"
          data-pdf-first-page-preview="true"
          fetchPriority="high"
          decoding="async"
          className="pointer-events-none absolute inset-0 h-full w-full bg-[var(--bg-canvas)] object-contain opacity-40"
          onError={(event) => {
            event.currentTarget.hidden = true;
            onPreviewError?.();
          }}
        />
      ) : null}
    </div>
  );

  if (chrome === "page") {
    return (
      <div
        data-testid="walkthrough-opening"
        data-loading="true"
        aria-busy="true"
        aria-label="Loading walkthrough"
        className="flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]"
      >
        {well}
      </div>
    );
  }

  return (
    <div
      data-testid="walkthrough-viewer"
      data-loading="true"
      aria-busy="true"
      aria-label="Loading walkthrough"
      className="viewer-editorial viewer-surfaces flex h-full flex-1 flex-col bg-[var(--bg-canvas)]"
    >
      <div className="flex h-9 shrink-0 items-center gap-3 border-b border-[var(--rule)] bg-[var(--bg-chrome)] px-3">
        <div className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--ink)]">{name}</div>
      </div>
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div
          aria-hidden="true"
          className="w-12 shrink-0 border-r border-[var(--rule)] bg-[var(--bg-chrome)]"
        />
        {well}
        <div
          aria-hidden="true"
          className="w-12 shrink-0 border-l border-[var(--rule)] bg-[var(--bg-chrome)]"
        />
      </div>
    </div>
  );
}
