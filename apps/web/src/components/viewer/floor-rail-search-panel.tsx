"use client";

import { FIELD_FOCUS } from "@/components/upload/home/home-control-classes";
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
import { searchMatchStarts } from "./search-match-options";
import { RailIcon } from "./floor-rail-icons";
import { useViewerActiveState } from "./viewer-active-state";

const FONT_FAMILY =
  "var(--font-geist-sans), system-ui, sans-serif";
const SEARCH_DEBOUNCE_MS = 120;
type SearchOptions = { matchCase: boolean; wholeWord: boolean };
const defaultOptions: SearchOptions = { matchCase: false, wholeWord: false };
// The rail unmounts when collapsed. Its text cache belongs to one open drawing.
const lastSearch = new WeakMap<
  Map<string, Promise<PageTextData | null>>,
  { query: string; options: SearchOptions }
>();

const MAX_RENDERED_SEARCH_ROWS = 120;
const RAIL_PANEL_BG = "var(--bg-elev-1)";
const RAIL_HOVER_BG = "var(--bg-elev-2)";
const RAIL_STRONG_HOVER_BG = "var(--surface-hover-strong)";
const RAIL_BORDER = "var(--border-1)";
const RAIL_ACCENT = "var(--accent)";
const RAIL_ACCENT_BG = "var(--bg-elev-3)";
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
      <strong className="rounded-[2px] bg-[var(--accent)] px-[2px] text-[var(--on-accent)]">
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
          className="min-w-5 rounded px-[6px] py-[2px] text-center text-[10px] font-semibold"
          style={{
            background: isActive ? RAIL_ACCENT : RAIL_STRONG_HOVER_BG,
            color: isActive ? "var(--on-accent)" : "var(--text-primary)",
          }}
        >
          {index + 1}
        </span>
        <span className="rounded bg-[var(--accent-bg)] px-[6px] py-[2px] text-[11px] font-semibold text-[var(--accent)]">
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
  visible = true,
  autoFocus = true,
  entries,
  searchResults,
  activeSearchResultId,
  onSearchResultsChange,
  onActiveSearchResultChange,
  onJumpToSearchResult,
  pdfCache,
  pageTextCache,
}: {
  visible?: boolean;
  /** Focus the field when the panel shows. Off on a phone: the keyboard
   * comes up only when the field is tapped (Survey's focusRequestToken). */
  autoFocus?: boolean;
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
  const [query, setQuery] = useState(() => lastSearch.get(pageTextCache)?.query ?? "");
  const [options, setOptions] = useState(() => lastSearch.get(pageTextCache)?.options ?? defaultOptions);
  const pendingFirstMatch = useRef(false);
  const [isSearching, setIsSearching] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const searchRunRef = useRef(0);
  const trimmedQuery = query.trim();
  useEffect(() => {
    lastSearch.set(pageTextCache, { query, options });
  }, [pageTextCache, query, options]);

  useEffect(() => {
    if (visible && activeViewer.isActive) {
      if (autoFocus) inputRef.current?.focus({ preventScroll: true });
    } else pendingFirstMatch.current = false;
  }, [visible, activeViewer.isActive, autoFocus]);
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
      if (!trimmedQuery) {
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
      let publishedCount = 0;
      setIsSearching(true);
      setProgress({ current: 0, total: pdfEntries.length });

      for (let index = 0; index < pdfEntries.length; index += 1) {
        if (searchRunRef.current !== runId) return;
        const entry = pdfEntries[index];
        const pageData = await loadPageTextData(entry, pdfCache, pageTextCache);
        if (searchRunRef.current !== runId) return;
        if (!pageData?.text) {
          setProgress({ current: index + 1, total: pdfEntries.length });
          continue;
        }

        const text = pageData.text;
        for (const matchIndex of searchMatchStarts(text, trimmedQuery, options)) {
          const { snippet, matchIndex: snippetMatchIndex } = createSnippet(
            text,
            matchIndex,
            matchIndex + trimmedQuery.length,
          );
          const rectangles = buildRectanglesForMatch(
            pageData,
            matchIndex,
            trimmedQuery.length,
          );
          results.push({
            id: `${entry.key}:${matchIndex}:${results.length}`,
            sheetKey: entry.key,
            floorId: entry.floorId,
            pageIndex: entry.pageIndex,
            sheetNumber: entry.sheetNumber,
            matchIndex,
            length: trimmedQuery.length,
            snippet,
            snippetMatchIndex,
            rectangles,
            bounds: calculateSearchBounds(rectangles),
          });
        }

        setProgress({ current: index + 1, total: pdfEntries.length });
        if (results.length > publishedCount && (publishedCount === 0 || (index + 1) % 3 === 0)) {
          onSearchResultsChange([...results]);
          if (publishedCount === 0) onActiveSearchResultChange(results[0].id);
          publishedCount = results.length;
        }
      }

      if (searchRunRef.current === runId) {
        if (publishedCount !== results.length || !results.length) onSearchResultsChange(results);
        if (!results.length) onActiveSearchResultChange(null);
        setIsSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      searchRunRef.current++;
    };
  }, [
    entries,
    trimmedQuery,
    options,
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

  const resetResults = useCallback((searching: boolean) => {
    pendingFirstMatch.current = false;
    searchRunRef.current++;
    onSearchResultsChange([]);
    onActiveSearchResultChange(null);
    setIsSearching(searching);
    setProgress({ current: 0, total: 0 });
  }, [onActiveSearchResultChange, onSearchResultsChange]);

  function changeQuery(value: string) {
    if (value.trim() !== trimmedQuery) resetResults(Boolean(value.trim()));
    setQuery(value);
  }

  function toggleOption(option: keyof SearchOptions) {
    resetResults(Boolean(trimmedQuery));
    setOptions((current) => ({ ...current, [option]: !current[option] }));
    inputRef.current?.focus({ preventScroll: true });
  }

  const clearSearch = useCallback(() => {
    setQuery("");
    resetResults(false);
    inputRef.current?.focus();
  }, [resetResults]);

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

  // Survey remembers Enter during a scan. Consume it as soon as the first sheet has a match.
  useEffect(() => {
    if (!pendingFirstMatch.current || !searchResults.length || !activeViewer.isActive || !visible) return;
    pendingFirstMatch.current = false;
    navigateToIndex(0);
  }, [searchResults, navigateToIndex, activeViewer.isActive, visible]);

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
      const state = shortcutStateRef.current;
      if (!state?.walkthroughId || !state.isActive) return;
      const isInputFocused = document.activeElement === inputRef.current;
      const isCmdOrCtrlG =
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "g";
      if (event.key === "Enter" && isInputFocused && !event.isComposing) {
        event.preventDefault();
        if (state.hasResults) state.navigateStep(event.shiftKey ? -1 : 1);
        else if (!event.shiftKey && inputRef.current?.value.trim()) pendingFirstMatch.current = true;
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
            aria-label="Search text in PDF"
            onChange={(event) => changeQuery(event.target.value)}
            onKeyDown={(event) => {
              // One Escape does one thing: with a query it only clears it;
              // with none it goes on to close the sheet or panel around it.
              if (event.key !== "Escape" || event.nativeEvent.isComposing || !query) return;
              event.preventDefault();
              event.stopPropagation();
              event.nativeEvent.stopPropagation();
              clearSearch();
            }}
            placeholder="Search text in PDF..."
            className={`w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] py-2 pl-9 pr-8 text-[13px] text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-muted)] ${FIELD_FOCUS}`}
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

        {/* Survey's Match case / Whole word chips (searchTextPanel.css): 28x22
            with a hairline at rest; a finger gets 44x36 and 14px words (#684). */}
        <div role="group" aria-label="Search options" className="mt-1.5 flex gap-1 phone:gap-2 pointer-coarse:gap-2">
          {(["matchCase", "wholeWord"] as const).map((key) => {
            const label = key === "matchCase" ? "Match case" : "Whole word";
            return (
              <button
                key={key}
                type="button"
                aria-label={label}
                data-tip={label}
                aria-pressed={options[key]}
                onClick={() => toggleOption(key)}
                className="h-[22px] min-w-7 rounded border border-[var(--border-1)] px-1.5 text-[12px] font-medium leading-none text-[var(--text-muted)] transition-colors duration-[var(--motion-state,150ms)] ease-[cubic-bezier(0.33,1,0.68,1)] hover:bg-[var(--state-hover)] hover:text-[var(--text-primary)] active:bg-[var(--state-pressed)] active:duration-0 aria-pressed:border-[var(--edge)] aria-pressed:bg-[var(--bg-elev-3)] aria-pressed:text-[var(--text-primary)] phone:h-9 phone:min-w-11 phone:text-[14px] pointer-coarse:h-9 pointer-coarse:min-w-11 pointer-coarse:text-[14px]"
              >
                {key === "matchCase" ? "Aa" : <u className="underline-offset-2">ab</u>}
              </button>
            );
          })}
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
              className="h-full w-full origin-left bg-[var(--accent)] transition-transform duration-[var(--motion-state)] ease-[var(--ease-state)]"
              style={{
                transform: `scaleX(${Math.max(0, Math.min(1, progress.current / progress.total))})`,
              }}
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
            {progress.total ? `Searching... (${progress.current}/${progress.total} sheets)` : "Searching..."}
          </div>
        ) : null}
        {!isSearching && query && searchResults.length === 0 ? (
          <div className="px-4 py-8 text-center text-[13px] leading-[1.4] text-[var(--text-muted)]">
            No results found
          </div>
        ) : null}
        {!isSearching && !query ? (
          <div className="px-4 py-8 text-center text-[13px] leading-[1.4] text-[var(--text-muted)]">
            Enter a search term to find text in the PDF
          </div>
        ) : null}
        {searchResults.length > 0 ? (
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
