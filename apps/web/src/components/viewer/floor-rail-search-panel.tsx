"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  calculateSearchBounds,
  createSnippet,
  type RailSearchResult,
  type SheetEntry,
} from "./floor-rail-model";
import {
  buildRectanglesForMatch,
  loadPageTextData,
  type PageTextData,
  type PdfDocumentLike,
} from "./floor-rail-pdf";
import { RailIcon } from "./floor-rail-icons";
import { useViewerActiveState } from "./viewer-active-state";
import { isNotesInteractionTarget } from "./viewer-hotkeys";

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif';
const SEARCH_DEBOUNCE_MS = 200;
const MAX_RENDERED_SEARCH_ROWS = 120;
const RAIL_PANEL_BG = "var(--bg-elev-1)";
const RAIL_HOVER_BG = "var(--bg-elev-2)";
const RAIL_STRONG_HOVER_BG = "var(--surface-hover-strong)";
const RAIL_BORDER = "var(--border-1)";
const RAIL_ACCENT = "var(--accent)";
const RAIL_ACCENT_BG = "var(--accent-bg)";
const RAIL_TEXT_SECONDARY = "var(--text-secondary)";
const RAIL_TEXT_MUTED = "var(--text-muted)";

function highlightSnippet(
  text: string,
  matchIndex: number,
  queryLength: number,
) {
  if (matchIndex < 0 || queryLength <= 0) return text;
  return (
    <>
      {text.slice(0, matchIndex)}
      <strong className="rounded-[2px] bg-[var(--accent)] px-[2px] text-white">
        {text.slice(matchIndex, matchIndex + queryLength)}
      </strong>
      {text.slice(matchIndex + queryLength)}
    </>
  );
}

type IndexedSearchResult = {
  index: number;
  result: RailSearchResult;
};

type SearchResultWindow = {
  endIndex: number;
  results: IndexedSearchResult[];
  startIndex: number;
};

function selectSearchResultWindow(
  searchResults: RailSearchResult[],
  activeIndex: number,
): SearchResultWindow {
  const windowSize = Math.min(searchResults.length, MAX_RENDERED_SEARCH_ROWS);
  const anchorIndex = activeIndex >= 0 ? activeIndex : 0;
  const startIndex =
    Math.floor(anchorIndex / MAX_RENDERED_SEARCH_ROWS) *
    MAX_RENDERED_SEARCH_ROWS;
  const results = searchResults
    .slice(startIndex, startIndex + windowSize)
    .map((result, offset) => ({ result, index: startIndex + offset }));
  return {
    endIndex: startIndex + results.length,
    results,
    startIndex,
  };
}

const SearchResultRow = memo(function SearchResultRow({
  result,
  index,
  isActive,
  queryLength,
  onSelect,
}: {
  result: RailSearchResult;
  index: number;
  isActive: boolean;
  queryLength: number;
  onSelect: (result: RailSearchResult) => void;
}) {
  return (
    <button
      type="button"
      data-result-index={index}
      onClick={() => onSelect(result)}
      className="rounded-md border px-3 py-[10px] text-left text-[12px] text-[var(--text-primary)] transition-colors"
      style={{
        background: isActive ? RAIL_ACCENT_BG : RAIL_PANEL_BG,
        borderColor: isActive ? RAIL_ACCENT : RAIL_BORDER,
      }}
      onMouseEnter={(event) => {
        if (!isActive) event.currentTarget.style.background = RAIL_HOVER_BG;
      }}
      onMouseLeave={(event) => {
        if (!isActive) event.currentTarget.style.background = RAIL_PANEL_BG;
      }}
    >
      <div className="mb-1 flex items-center gap-2">
        <span
          className="min-w-5 rounded px-[6px] py-[2px] text-center text-[10px] font-semibold text-white"
          style={{
            background: isActive ? RAIL_ACCENT : RAIL_STRONG_HOVER_BG,
          }}
        >
          {index + 1}
        </span>
        <span className="rounded bg-[var(--accent-bg)] px-[6px] py-[2px] text-[11px] font-semibold text-[#8ab4ff]">
          Sheet {result.sheetNumber}
        </span>
      </div>
      <div className="overflow-hidden text-[12px] leading-[1.4] text-[var(--text-muted)]">
        {highlightSnippet(
          result.snippet,
          result.snippetMatchIndex,
          queryLength,
        )}
      </div>
    </button>
  );
});

export function SearchPanel({
  entries,
  searchResults,
  activeSearchResultId,
  onSearchResultsChange,
  onActiveSearchResultChange,
  onJumpToSearchResult,
  pdfCache,
  pageTextCache,
}: {
  entries: SheetEntry[];
  searchResults: RailSearchResult[];
  activeSearchResultId: string | null;
  onSearchResultsChange: (results: RailSearchResult[]) => void;
  onActiveSearchResultChange: (id: string | null) => void;
  onJumpToSearchResult: (result: RailSearchResult) => void;
  pdfCache: Map<string, Promise<PdfDocumentLike>>;
  pageTextCache: Map<string, Promise<PageTextData | null>>;
}) {
  const activeViewer = useViewerActiveState();
  const [query, setQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const searchRunRef = useRef(0);
  const normalizedQuery = query.trim().toLowerCase();
  const activeIndex = activeSearchResultId
    ? searchResults.findIndex((result) => result.id === activeSearchResultId)
    : searchResults.length > 0
      ? 0
      : -1;
  const renderedResultWindow = useMemo(
    () => selectSearchResultWindow(searchResults, activeIndex),
    [activeIndex, searchResults],
  );

  useEffect(() => {
    const runId = searchRunRef.current + 1;
    searchRunRef.current = runId;

    const timer = window.setTimeout(async () => {
      if (!normalizedQuery) {
        onSearchResultsChange([]);
        onActiveSearchResultChange(null);
        setIsSearching(false);
        setProgress({ current: 0, total: 0 });
        return;
      }

      const pdfEntries = entries.filter(
        (entry) => entry.assetFormat === "pdf" && entry.signedUrl,
      );
      const results: RailSearchResult[] = [];
      setIsSearching(true);
      setProgress({ current: 0, total: pdfEntries.length });

      for (let index = 0; index < pdfEntries.length; index += 1) {
        if (searchRunRef.current !== runId) return;
        const entry = pdfEntries[index];
        const pageData = await loadPageTextData(entry, pdfCache, pageTextCache);
        if (!pageData?.text) {
          setProgress({ current: index + 1, total: pdfEntries.length });
          continue;
        }

        const text = pageData.text;
        const lowerText = text.toLowerCase();
        let matchIndex = lowerText.indexOf(normalizedQuery);
        while (matchIndex !== -1) {
          const { snippet, matchIndex: snippetMatchIndex } = createSnippet(
            text,
            matchIndex,
            matchIndex + normalizedQuery.length,
          );
          const rectangles = buildRectanglesForMatch(
            pageData,
            matchIndex,
            normalizedQuery.length,
          );
          results.push({
            id: `${entry.key}:${matchIndex}:${results.length}`,
            sheetKey: entry.key,
            floorId: entry.floorId,
            pageIndex: entry.pageIndex,
            sheetNumber: entry.sheetNumber,
            matchIndex,
            length: normalizedQuery.length,
            snippet,
            snippetMatchIndex,
            rectangles,
            bounds: calculateSearchBounds(rectangles),
          });
          matchIndex = lowerText.indexOf(normalizedQuery, matchIndex + 1);
        }

        setProgress({ current: index + 1, total: pdfEntries.length });
        if ((index + 1) % 3 === 0) onSearchResultsChange([...results]);
      }

      if (searchRunRef.current === runId) {
        onSearchResultsChange(results);
        onActiveSearchResultChange(results[0]?.id ?? null);
        setIsSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [
    entries,
    normalizedQuery,
    onActiveSearchResultChange,
    onSearchResultsChange,
    pageTextCache,
    pdfCache,
  ]);

  useEffect(() => {
    if (activeIndex < 0 || !resultsRef.current) return;
    resultsRef.current
      .querySelector(`[data-result-index="${activeIndex}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [activeIndex]);

  const clearSearch = useCallback(() => {
    setQuery("");
    onSearchResultsChange([]);
    onActiveSearchResultChange(null);
    inputRef.current?.focus();
  }, [onActiveSearchResultChange, onSearchResultsChange]);

  const navigateToIndex = useCallback(
    (index: number) => {
      if (searchResults.length === 0) return;
      const normalizedIndex =
        (index + searchResults.length) % searchResults.length;
      const result = searchResults[normalizedIndex];
      onActiveSearchResultChange(result.id);
      onJumpToSearchResult(result);
    },
    [onActiveSearchResultChange, onJumpToSearchResult, searchResults],
  );

  const shortcutStateRef = useRef<{
    clearSearch: () => void;
    hasResults: boolean;
    isActive: boolean;
    navigateStep: (step: number) => void;
    walkthroughId: string | null;
  } | null>(null);

  useEffect(() => {
    shortcutStateRef.current = {
      clearSearch,
      hasResults: searchResults.length > 0,
      isActive: activeViewer.isActive,
      navigateStep: (step) => navigateToIndex(activeIndex + step),
      walkthroughId: activeViewer.walkthroughId,
    };
  }, [
    activeIndex,
    activeViewer.isActive,
    activeViewer.walkthroughId,
    clearSearch,
    navigateToIndex,
    searchResults.length,
  ]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isNotesInteractionTarget(event.target)) return;
      const state = shortcutStateRef.current;
      if (!state?.walkthroughId || !state.isActive) return;
      const isInputFocused = document.activeElement === inputRef.current;
      const isCmdOrCtrlG =
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "g";
      if (event.key === "Enter" && isInputFocused && state.hasResults) {
        event.preventDefault();
        state.navigateStep(event.shiftKey ? -1 : 1);
      }
      if ((event.key === "F3" || isCmdOrCtrlG) && state.hasResults) {
        event.preventDefault();
        state.navigateStep(event.shiftKey ? -1 : 1);
      }
      if (event.key === "Escape" && isInputFocused) {
        event.preventDefault();
        state.clearSearch();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const selectResult = useCallback(
    (result: RailSearchResult) => {
      onActiveSearchResultChange(result.id);
      onJumpToSearchResult(result);
    },
    [onActiveSearchResultChange, onJumpToSearchResult],
  );

  return (
    <div
      className="flex h-full flex-col bg-[var(--bg-chrome)]"
      style={{ fontFamily: FONT_FAMILY }}
    >
      <div className="border-b border-[var(--border-1)] bg-[var(--bg-chrome)] p-3">
        <div className="relative flex items-center">
          <span className="pointer-events-none absolute left-[10px] text-[var(--text-muted)]">
            <RailIcon name="search" size={16} color={RAIL_TEXT_MUTED} />
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search text in PDF..."
            className="w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] py-2 pl-9 pr-8 text-[13px] text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
          />
          {query ? (
            <button
              type="button"
              onClick={clearSearch}
              className="absolute right-2 rounded p-1 hover:bg-[var(--bg-elev-2)]"
              aria-label="Clear search"
            >
              <RailIcon name="close" size={14} color={RAIL_TEXT_MUTED} />
            </button>
          ) : null}
        </div>

        {searchResults.length > 0 ? (
          <div className="mt-[10px] flex items-center justify-between rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-2 py-[6px]">
            <div
              data-testid="search-result-counter"
              className="text-[12px] font-medium text-[var(--text-primary)]"
            >
              <span className="text-[var(--accent)]">
                {activeIndex >= 0 ? activeIndex + 1 : 0}
              </span>
              <span className="text-[var(--text-muted)]"> of </span>
              <span className="text-[var(--accent)]">
                {searchResults.length}
              </span>
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => navigateToIndex(activeIndex - 1)}
                className="rounded border border-[var(--border-1)] px-2 py-1 hover:bg-[var(--bg-elev-2)]"
                title="Previous match (Shift+Enter)"
              >
                <RailIcon
                  name="chevronUp"
                  size={14}
                  color={RAIL_TEXT_SECONDARY}
                />
              </button>
              <button
                type="button"
                onClick={() => navigateToIndex(activeIndex + 1)}
                className="rounded border border-[var(--border-1)] px-2 py-1 hover:bg-[var(--bg-elev-2)]"
                title="Next match (Enter)"
              >
                <RailIcon
                  name="chevronDown"
                  size={14}
                  color={RAIL_TEXT_SECONDARY}
                />
              </button>
            </div>
          </div>
        ) : null}

        {isSearching && progress.total > 0 ? (
          <div className="mt-2 h-[3px] overflow-hidden rounded-sm bg-[var(--bg-elev-2)]">
            <div
              className="h-full bg-[var(--accent)] transition-[width] duration-100"
              style={{ width: `${(progress.current / progress.total) * 100}%` }}
            />
          </div>
        ) : null}
      </div>

      <div
        ref={resultsRef}
        className="flex-1 overflow-y-auto p-2 app-scrollbar"
      >
        {isSearching ? (
          <div className="p-5 text-center text-[13px] text-[var(--text-muted)]">
            Searching... ({progress.current}/{progress.total} sheets)
          </div>
        ) : null}
        {!isSearching && query && searchResults.length === 0 ? (
          <div className="px-5 py-10 text-center text-[13px] text-[var(--text-muted)]">
            No results found
          </div>
        ) : null}
        {!isSearching && !query ? (
          <div className="px-5 py-10 text-center text-[13px] text-[var(--text-muted)]">
            Enter a search term to find text in the PDF
          </div>
        ) : null}
        {!isSearching && searchResults.length > 0 ? (
          <div className="flex flex-col gap-[2px]">
            {renderedResultWindow.startIndex > 0 ? (
              <button
                type="button"
                aria-label="Previous result page"
                onClick={() =>
                  navigateToIndex(
                    Math.max(
                      renderedResultWindow.startIndex -
                        MAX_RENDERED_SEARCH_ROWS,
                      0,
                    ),
                  )
                }
                className="mb-1 rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 py-2 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
              >
                Previous results
              </button>
            ) : null}
            {renderedResultWindow.results.map(({ result, index }) => (
              <SearchResultRow
                key={result.id}
                result={result}
                index={index}
                isActive={result.id === activeSearchResultId}
                queryLength={query.trim().length}
                onSelect={selectResult}
              />
            ))}
            {renderedResultWindow.endIndex < searchResults.length ? (
              <button
                type="button"
                aria-label="Next result page"
                onClick={() => navigateToIndex(renderedResultWindow.endIndex)}
                className="mt-1 rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 py-2 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
              >
                Next results
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
