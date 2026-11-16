"use client";

import {
  getFavoriteToolsStore,
  useFavoriteTools,
  type FavoriteToolsStore,
} from "./favorite-tools-store";

// Hidden, the pinned tools bar leaves its pin in the left rail, so it is one
// press to bring it back (owner 2026-11-15, the same in Survey's rail).
export function FavoriteToolsRailButton({
  store: suppliedStore,
}: {
  store?: FavoriteToolsStore;
}) {
  const store = suppliedStore ?? getFavoriteToolsStore();
  const { visible } = useFavoriteTools(store);
  if (visible) return null;
  return (
    <div data-rail-extra className="flex justify-center">
      <button
        type="button"
        data-testid="pinned-tools-rail-show"
        aria-label="Show pinned tools"
        title="Show pinned tools"
        onClick={() => store.setVisible(true)}
        className="flex h-10 w-10 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
      >
        {/* Lucide's `pin` (ISC), the glyph Survey's rail button uses. */}
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 17v5" />
          <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
        </svg>
      </button>
    </div>
  );
}
