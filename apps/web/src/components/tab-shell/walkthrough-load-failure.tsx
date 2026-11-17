import Link from "next/link";

export function WalkthroughLoadFailure({
  title,
  message,
  onRetry,
  compact = false,
  homeLink = false,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
  compact?: boolean;
  /** A way out when there is nothing to retry, such as a deleted walkthrough. */
  homeLink?: boolean;
}) {
  return (
    <div
      className={
        compact
          ? "absolute right-4 top-4 z-50 max-w-sm rounded border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-4 py-3 shadow-lg"
          : "flex h-full items-center justify-center bg-[var(--bg-canvas)] px-6"
      }
    >
      <div role="alert" className={compact ? "text-left" : "max-w-md text-center"}>
        <h1 className={compact ? "text-sm font-semibold text-[var(--text-primary)]" : "text-lg font-semibold text-[var(--text-primary)]"}>
          {title}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{message}</p>
        {onRetry ? (
          <button
            type="button"
            className="mt-3 rounded border border-[var(--border-2)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
            onClick={onRetry}
          >
            Retry
          </button>
        ) : null}
        {homeLink ? (
          <Link
            href="/"
            className="mt-3 inline-block rounded border border-[var(--border-2)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
          >
            Go to Home
          </Link>
        ) : null}
      </div>
    </div>
  );
}
