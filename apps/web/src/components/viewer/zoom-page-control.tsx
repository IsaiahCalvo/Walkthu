"use client";

import { useEffect, useRef, useState } from "react";
import { normalizePageNumberInput } from "./zoom-controls-model";
import { PageChevron } from "./zoom-control-primitives";

import { usePageScroll, usePageSpread, spreadIndex } from "./page-spread";

export function ZoomPageControl({
  activePageNumber,
  pageCount,
  railOpen,
  onPageNumberChange,
}: {
  activePageNumber: number;
  pageCount: number;
  railOpen: boolean;
  onPageNumberChange: (pageNumber: number, step?: boolean) => void;
}) {
  const paged = usePageScroll() === "paged";
  const spread = usePageSpread();
  const group = spreadIndex(spread, activePageNumber - 1);
  const step = (delta: number) => paged
    ? onPageNumberChange(activePageNumber + delta, true)
    : onPageNumberChange(activePageNumber + delta);
  const [isEditingPage, setIsEditingPage] = useState(false);
  const [pageInput, setPageInput] = useState("");
  const pageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isEditingPage) return;
    pageInputRef.current?.focus();
    pageInputRef.current?.select();
  }, [isEditingPage]);

  function beginPageEdit() {
    setPageInput(String(activePageNumber));
    setIsEditingPage(true);
  }

  function commitPageEdit(value: string) {
    const nextValue = normalizePageNumberInput(value || "1", pageCount);
    const nextPage = Number.parseInt(nextValue || "1", 10);
    setPageInput(String(nextPage));
    setIsEditingPage(false);
    onPageNumberChange(nextPage);
  }

  return (
    <div
      className={`flex ${railOpen ? "h-8 min-w-[104px] items-center justify-center gap-0.5 px-1" : "flex-col items-center gap-0.5"}`}
    >
      <button
        type="button"
        onClick={() => step(-1)}
        disabled={paged ? group === 0 : activePageNumber <= 1}
        aria-label="Previous page"
        className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] max-sm:h-11 max-sm:w-11 pointer-coarse:h-11 pointer-coarse:w-11 enabled:hover:bg-[var(--bg-elev-2)] disabled:cursor-not-allowed disabled:opacity-35"
      >
        <PageChevron direction="back" vertical={!railOpen} />
      </button>
      <div className={`flex ${railOpen ? "items-center gap-0.5" : "flex-col items-center gap-0"}`}>
        {isEditingPage ? (
          <input
            ref={pageInputRef}
            value={pageInput}
            onChange={(event) =>
              setPageInput(normalizePageNumberInput(event.target.value, pageCount))
            }
            onBlur={() => commitPageEdit(pageInput)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              }
              if (event.key === "Escape") {
                setIsEditingPage(false);
              }
              if (event.key.length === 1 && !/\d/.test(event.key)) {
                event.preventDefault();
              }
            }}
            aria-label="Page number"
            inputMode="numeric"
            pattern="[0-9]*"
            className={`${railOpen ? "h-4" : "h-[15px]"} w-[3ch] bg-transparent p-0 text-center text-[10px] tabular-nums text-[var(--accent)] outline-none`}
          />
        ) : (
          <button
            type="button"
            onClick={beginPageEdit}
            className={`${railOpen ? "h-4" : "h-[15px]"} rounded px-0.5 text-[10px] leading-[15px] max-sm:h-11 max-sm:min-w-11 pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:text-[12px] pointer-coarse:leading-11 tabular-nums text-[var(--accent)] hover:bg-[var(--bg-elev-2)]`}
            aria-label="Edit page number"
          >
            {activePageNumber}
          </button>
        )}
        <span
          className={`${railOpen ? "h-4" : "h-3"} flex items-center justify-center text-[10px] leading-none tabular-nums text-[var(--text-muted)]`}
        >
          /
        </span>
        <span
          className={`${railOpen ? "h-4" : "h-[15px]"} text-[10px] leading-[15px] tabular-nums text-[var(--text-muted)]`}
        >
          {pageCount}
        </span>
      </div>
      <button
        type="button"
        onClick={() => step(1)}
        disabled={paged ? group >= spreadIndex(spread, pageCount - 1) : activePageNumber >= pageCount}
        aria-label="Next page"
        className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] max-sm:h-11 max-sm:w-11 pointer-coarse:h-11 pointer-coarse:w-11 enabled:hover:bg-[var(--bg-elev-2)] disabled:cursor-not-allowed disabled:opacity-35"
      >
        <PageChevron direction="forward" vertical={!railOpen} />
      </button>
    </div>
  );
}
