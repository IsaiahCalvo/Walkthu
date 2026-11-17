import type { FitMode } from "./zoom-controls-model";

export function FitIcon({ mode }: { mode: FitMode }) {
  const stroke = {
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 1.7,
  };

  if (mode === "fit-width") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5">
        <rect x="4" y="5" width="16" height="14" rx="1.5" {...stroke} />
        <path d="M7 12h10M7 12l3-3M7 12l3 3M17 12l-3-3M17 12l-3 3" {...stroke} />
      </svg>
    );
  }

  if (mode === "fit-height") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5">
        <rect x="5" y="4" width="14" height="16" rx="1.5" {...stroke} />
        <path d="M12 7v10M12 7l-3 3M12 7l3 3M12 17l-3-3M12 17l3-3" {...stroke} />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5">
      <rect x="6" y="3" width="12" height="18" rx="1.5" {...stroke} />
      <path d="M9 7h6M9 11h6M9 15h4" {...stroke} />
    </svg>
  );
}

// In the closed rail the pages stack, so the arrows point up and down, as
// Survey's do.
export function PageChevron({
  direction,
  vertical = false,
}: {
  direction: "back" | "forward";
  vertical?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 12 12"
      aria-hidden="true"
      className={`h-3.5 w-3.5 ${vertical ? "rotate-90" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
    >
      {direction === "back" ? (
        <path d="M7.5 2.5 4 6l3.5 3.5" />
      ) : (
        <path d="M4.5 2.5 8 6 4.5 9.5" />
      )}
    </svg>
  );
}

export function RailDivider({ railOpen }: { railOpen: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={
        railOpen
          ? "h-8 w-px bg-[var(--border-2)]"
          : "h-px w-8 bg-[var(--border-2)]"
      }
    />
  );
}
