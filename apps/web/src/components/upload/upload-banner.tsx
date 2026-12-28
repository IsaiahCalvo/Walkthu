"use client";

type Props = { message: string; onRetry?: () => void };

export function UploadBanner({ message, onRetry }: Props) {
  return (
    <div
      data-testid="upload-error-banner"
      className="mt-3 flex items-center justify-between gap-3 rounded-md border bg-[var(--destructive-bg)] border-[var(--destructive)] px-4 py-3 text-[13px] text-[var(--text-primary)]"
      role="alert"
    >
      <span>{message}</span>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md border border-[var(--destructive)] px-3 py-1 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elev-1)]"
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}
