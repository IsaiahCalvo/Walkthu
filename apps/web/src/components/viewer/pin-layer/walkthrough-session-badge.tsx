"use client";

function formatWalkthroughSession(value: string | null | undefined): string {
  if (!value) return "Walkthrough";
  return `Walkthrough ${new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

export function WalkthroughSessionBadge({
  startedAt,
  className = "",
}: {
  startedAt: string | null | undefined;
  className?: string;
}) {
  if (!startedAt) return null;

  const label = formatWalkthroughSession(startedAt);

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex h-4 w-4 items-center justify-center rounded-full border border-white/60 bg-black/65 text-[10px] font-semibold leading-none text-white shadow-sm ${className}`}
    >
      i
    </button>
  );
}
