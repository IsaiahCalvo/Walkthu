"use client";

type Props = { percent: number };

export function ProgressBar({ percent }: Props) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div
      data-testid="upload-progress-bar"
      data-percent={clamped}
      className="h-1.5 w-full rounded-full bg-[var(--bg-elev-1)] overflow-hidden"
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full bg-[var(--accent)] transition-[width]"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
