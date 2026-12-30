"use client";

import { useEffect, useRef, useState } from "react";
import { normalizePageNumberInput } from "./zoom-controls-model";
import { FooterSlot, RAIL_BUTTON, RAIL_VALUE, RailGlyph } from "./zoom-control-primitives";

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

  const atFirst = paged ? group === 0 : activePageNumber <= 1;
  const atLast = paged ? group >= spreadIndex(spread, pageCount - 1) : activePageNumber >= pageCount;
  const widest = "0".repeat(String(Math.max(1, pageCount)).length);
  const value = `${RAIL_VALUE} text-[11px] font-semibold text-[var(--text-1)]`;

  return (
    <div
      className={`flex items-center ${railOpen ? "h-8 min-w-[104px] justify-center gap-0.5 px-1" : "rail-stack flex-col gap-1"}`}
    >
      <span className="inline-flex" data-tip={atFirst ? "Already on the first page" : "Previous page"} data-tip-side="left">
        <button type="button" onClick={() => step(-1)} disabled={atFirst} aria-label="Previous page" className={RAIL_BUTTON}>
          <RailGlyph name={railOpen ? "left" : "up"} />
        </button>
      </span>
      {isEditingPage ? (
        <span className={value}>
          <FooterSlot widest={widest}>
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
              className="absolute inset-0 w-full bg-transparent p-0 text-center tabular-nums outline-none"
            />
          </FooterSlot>
        </span>
      ) : (
        <button
          type="button"
          onClick={beginPageEdit}
          className={`${value} hover:bg-[var(--hover)] active:bg-[var(--pressed)] active:transition-none`}
          aria-label="Edit page number"
          data-tip="Page: click to jump"
          data-tip-side="left"
        >
          <FooterSlot widest={widest}>
            <span className="justify-self-center [grid-area:1/1]">{activePageNumber}</span>
          </FooterSlot>
        </button>
      )}
      <span aria-hidden="true" className="block h-0.5 w-0.5 rounded-full bg-[var(--text-3)]" />
      <span className="flex h-5 items-center justify-center text-[10px] leading-none tabular-nums text-[var(--text-3)]">
        {pageCount}
      </span>
      <span className="inline-flex" data-tip={atLast ? "Already on the last page" : "Next page"} data-tip-side="left">
        <button type="button" onClick={() => step(1)} disabled={atLast} aria-label="Next page" className={RAIL_BUTTON}>
          <RailGlyph name={railOpen ? "right" : "down"} />
        </button>
      </span>
    </div>
  );
}
