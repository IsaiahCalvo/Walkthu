"use client";

import { useEffect, useRef, useState } from "react";
import {resolvePageInput} from "./survey/utils/pageNavigationMath";
import { normalizePageNumberInput } from "./zoom-controls-model";
import { useTooltip } from "./survey/tabs/Tooltip";
import { PageChevron } from "./zoom-control-primitives";

export function ZoomPageControl({
  activePageNumber,
  pageCount,
  railOpen,
  onPageNumberChange,
  onPageNumberInputChange,
}: {
  activePageNumber: number;
  pageCount: number;
  railOpen: boolean;
  onPageNumberChange: (pageNumber: number) => void;
  onPageNumberInputChange?:(pageNumber:number)=>void;
}) {
  const tip = useTooltip();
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
    const nextPage=resolvePageInput(value,pageCount);
    setIsEditingPage(false);
    if(nextPage===null)return;
    setPageInput(String(nextPage));
    (onPageNumberInputChange??onPageNumberChange)(nextPage);
  }

  return (
    <div
      className={`flex ${railOpen ? "h-8 min-w-[104px] items-center justify-center gap-0.5 px-1" : "flex-col items-center gap-1"}`}
    >
      <span className="inline-flex" {...tip(activePageNumber <= 1 ? "Already on the first page" : "Previous page", railOpen ? "above" : "left")}>
      <button
        type="button"
        onClick={() => onPageNumberChange(activePageNumber - 1)}
        disabled={activePageNumber <= 1}
        aria-label="Previous page"
        className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:pointer-events-none disabled:opacity-35"
      >
        <PageChevron direction="back" vertical={!railOpen} />
      </button>
      </span>
      <div className={`flex ${railOpen ? "items-center gap-0.5" : "flex-col items-center gap-1"}`}>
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
            className={`${railOpen ? "h-4" : "h-5"} w-[3ch] bg-transparent p-0 text-center text-[10px] tabular-nums text-[var(--accent)] outline-none`}
          />
        ) : (
          <button
            type="button"
            onClick={beginPageEdit}
            className={`${railOpen ? "h-4" : "h-5"} rounded px-0.5 text-[10px] leading-5 tabular-nums text-[var(--accent)] hover:bg-[var(--bg-elev-2)]`}
            aria-label="Edit page number"
          >
            {activePageNumber}
          </button>
        )}
        <span aria-hidden="true" data-testid="rail-page-dot" className={railOpen ? "mx-0.5 h-0.5 w-0.5 rounded-full bg-[var(--text-muted)]" : "h-0.5 w-0.5 rounded-full bg-[var(--text-muted)]"} />
        <span
          className={`${railOpen ? "h-4" : "h-5"} flex items-center justify-center text-[10px] leading-none tabular-nums text-[var(--text-muted)]`}
        >
          {pageCount}
        </span>
      </div>
      <span className="inline-flex" {...tip(activePageNumber >= pageCount ? "Already on the last page" : "Next page", railOpen ? "above" : "left")}>
      <button
        type="button"
        onClick={() => onPageNumberChange(activePageNumber + 1)}
        disabled={activePageNumber >= pageCount}
        aria-label="Next page"
        className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:pointer-events-none disabled:opacity-35"
      >
        <PageChevron direction="forward" vertical={!railOpen} />
      </button>
      </span>
    </div>
  );
}
