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
        className="h-full w-full origin-left bg-[var(--accent)] transition-transform duration-[var(--motion-state)] ease-[var(--ease-state)]"
        style={{ transform: `scaleX(${clamped / 100})` }}
      />
    </div>
  );
}
