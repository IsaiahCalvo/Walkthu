"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClearSearch } from "@/components/clear-search";
import { PanelRowsSkeleton } from "@/components/skeleton/skeleton";
import Icon from "@/vendor/survey-viewer/src/Icons";
import { buildSearchSnippet } from "@/vendor/survey-viewer/src/utils/searchMatchNavigation";
import "@/vendor/survey-viewer/src/sidebar/searchTextPanel.css";
import { calculateSearchBounds, type RailSearchResult, type SheetEntry } from "./floor-rail-model";
import {
  buildRectanglesForMatch,
  loadPageTextData,
  matchLineHeight,
  type PageTextData,
  type PdfDocumentLike,
} from "./floor-rail-pdf";
import { searchMatchLength, searchMatchStarts } from "./search-match-options";
import "./survey-panels.css";
import { usePhoneWidth } from "./use-phone-width";
import { useViewerActiveState } from "./viewer-active-state";

// Survey's Search text panel (its sidebar/SearchTextPanel.jsx, KAL-990): the
// same rows, words, keys and timing over Walkthru's own reader, because a walk
// is several PDFs where Survey's document is one.
const SEARCH_DEBOUNCE_MS = 120;
/** One letter matches nearly every line of a drawing. */
const SEARCH_MIN_QUERY_LENGTH = 2;
const PUBLISH_EVERY_MS = 90;
const WORK_SLICE_MS = 30;

type SearchOptions = { matchCase: boolean; wholeWord: boolean };
const defaultOptions: SearchOptions = { matchCase: false, wholeWord: false };
// The rail unmounts when collapsed. Its text cache belongs to one open drawing.
const lastSearch = new WeakMap<
  Map<string, Promise<PageTextData | null>>,
  { query: string; options: SearchOptions; doneKey: string; searchedQuery: string }
>();

const READ_AT_ONCE = 16;
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const SearchResultRow = memo(function SearchResultRow({
  result,
  index,
  isActive,
  onSelect,
}: {
  result: RailSearchResult;
  index: number;
  isActive: boolean;
  onSelect: (result: RailSearchResult) => void;
}) {
  const { snippet, snippetMatchIndex: at } = result;
  const end = at + (result.snippetMatchLength ?? result.length);
  return (
    <div
      role="option"
      aria-selected={isActive}
      tabIndex={-1}
      data-result-index={index}
      className={`search-text-result${isActive ? " is-active" : ""}`}
      onClick={() => onSelect(result)}
    >
      {at < 0 ? (
        snippet
      ) : (
        <>
          {snippet.slice(0, at)}
          <mark className="search-text-result__match">{snippet.slice(at, end)}</mark>
          {snippet.slice(end)}
        </>
      )}
    </div>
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
  onClearSearch,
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
  /** `picked`: a row was chosen, not stepped to (a phone's sheet closes on a pick). */
  onJumpToSearchResult: (result: RailSearchResult, picked: boolean) => void;
  /** The words were cleared: the view goes back to the zoom it had before the first jump. */
  onClearSearch?: () => void;
  pdfCache: Map<string, Promise<PdfDocumentLike>>;
  pageTextCache: Map<string, Promise<PageTextData | null>>;
}) {
  const phone = usePhoneWidth();
  const activeViewer = useViewerActiveState();
  const [restored] = useState(() => lastSearch.get(pageTextCache));
  const [query, setQuery] = useState(restored?.query ?? "");
  const [options, setOptions] = useState(restored?.options ?? defaultOptions);
  const [isSearching, setIsSearching] = useState(false);
  const [unread, setUnread] = useState(0);
  /** The words the results on screen belong to. */
  const [searchedQuery, setSearchedQuery] = useState(searchResults.length ? (restored?.searchedQuery ?? "") : "");
  const pendingFirstMatch = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const searchRunRef = useRef(0);
  const doneKeyRef = useRef(searchResults.length ? (restored?.doneKey ?? "") : "");
  const activeIdRef = useRef(activeSearchResultId);
  const trimmedQuery = query.trim();
  const pagesKey = useMemo(
    () => entries.map((entry) => `${entry.key}:${entry.sheetNumber}:${entry.signedUrl ? 1 : 0}`).join("|"),
    [entries],
  );
  const searchKey = `${trimmedQuery}::${options.matchCase ? "C" : ""}${options.wholeWord ? "W" : ""}::${pagesKey}`;

  useEffect(() => {
    activeIdRef.current = activeSearchResultId;
  }, [activeSearchResultId]);
  const remember = useCallback(
    () => lastSearch.set(pageTextCache, { query, options, doneKey: doneKeyRef.current, searchedQuery }),
    [options, pageTextCache, query, searchedQuery],
  );
  useEffect(() => {
    remember();
  }, [remember, isSearching]);

  useEffect(() => {
    if (visible && activeViewer.isActive) {
      if (autoFocus) inputRef.current?.focus({ preventScroll: true });
    } else pendingFirstMatch.current = false;
  }, [visible, activeViewer.isActive, autoFocus]);

  const activeIndex = activeSearchResultId
    ? searchResults.findIndex((result) => result.id === activeSearchResultId)
    : -1;

  const latest = useRef({ entries, options, onSearchResultsChange, onActiveSearchResultChange, onClearSearch });
  useEffect(() => {
    latest.current = { entries, options, onSearchResultsChange, onActiveSearchResultChange, onClearSearch };
  });

  const runSearch = useCallback(
    async (words: string, key: string) => {
      const runId = (searchRunRef.current += 1);
      const { entries: pages, options: matching } = latest.current;
      const publish = (results: RailSearchResult[]) => latest.current.onSearchResultsChange(results);
      const dropActive = () => {
        if (activeIdRef.current !== null) latest.current.onActiveSearchResultChange(null);
        activeIdRef.current = null;
      };
      setSearchedQuery(words);
      setUnread(0);
      if (words.length < SEARCH_MIN_QUERY_LENGTH) {
        doneKeyRef.current = key;
        publish([]);
        dropActive();
        setIsSearching(false);
        if (!words) latest.current.onClearSearch?.();
        return;
      }
      setIsSearching(true);
      dropActive();
      const length = searchMatchLength(words, matching);
      const results: RailSearchResult[] = [];
      let missed = 0;
      let published = 0;
      let publishedAt = 0;
      let sliceStart = performance.now();
      for (const [index, entry] of pages.entries()) {
        // Survey reads this many pages at once. One by one, each page waited
        // for the list to redraw, and a 600 page set took minutes.
        if (index % READ_AT_ONCE === 0) {
          await Promise.allSettled(
            pages.slice(index, index + READ_AT_ONCE).map((next) => loadPageTextData(next, pdfCache, pageTextCache)),
          );
          if (searchRunRef.current !== runId) return;
        }
        if (entry.assetFormat !== "pdf" || !entry.signedUrl) continue;
        let page: Awaited<ReturnType<typeof loadPageTextData>> = null;
        try {
          page = await loadPageTextData(entry, pdfCache, pageTextCache);
        } catch {
          // One page that can't be read never stops the search of the others.
          missed += 1;
        }
        if (searchRunRef.current !== runId) return;
        if (!page?.text) continue;
        for (const at of searchMatchStarts(page.text, words, matching)) {
          const { snippet, matchIndex, matchLength } = buildSearchSnippet(page.text, at, at + length);
          const rectangles = buildRectanglesForMatch(page, at, length);
          results.push({
            id: `${entry.key}:${at}:${results.length}`,
            sheetKey: entry.key,
            floorId: entry.floorId,
            pageIndex: entry.pageIndex,
            sheetNumber: entry.sheetNumber,
            matchIndex: at,
            length,
            snippet,
            snippetMatchIndex: matchIndex,
            snippetMatchLength: matchLength,
            lineHeight: matchLineHeight(page, at, length),
            rectangles,
            bounds: calculateSearchBounds(rectangles),
          });
        }
        // The last search's rows stay until this one has a hit, so the list
        // never blinks empty while you type.
        const now = performance.now();
        if (results.length > published && now - publishedAt >= PUBLISH_EVERY_MS) {
          if (published === 0) dropActive();
          published = results.length;
          publishedAt = now;
          publish([...results]);
          await nextTask();
          sliceStart = performance.now();
        } else if (now - sliceStart >= WORK_SLICE_MS) {
          await nextTask();
          sliceStart = performance.now();
        }
        if (searchRunRef.current !== runId) return;
      }
      if (published === 0) dropActive();
      if (published !== results.length || !results.length) publish(results);
      doneKeyRef.current = key;
      setUnread(missed);
      setIsSearching(false);
    },
    [pageTextCache, pdfCache],
  );

  useEffect(() => {
    if (searchKey === doneKeyRef.current) return;
    const timer = window.setTimeout(() => void runSearch(trimmedQuery, searchKey), trimmedQuery ? SEARCH_DEBOUNCE_MS : 0);
    return () => {
      window.clearTimeout(timer);
      searchRunRef.current += 1;
    };
  }, [runSearch, searchKey, trimmedQuery]);

  useEffect(() => {
    if (activeIndex < 0 || !resultsRef.current) return;
    resultsRef.current
      .querySelector(`[data-result-index="${activeIndex}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [activeIndex]);

  function changeQuery(value: string) {
    pendingFirstMatch.current = false;
    setQuery(value);
  }

  function toggleOption(option: keyof SearchOptions) {
    pendingFirstMatch.current = false;
    setOptions((current) => ({ ...current, [option]: !current[option] }));
  }

  const clearSearch = () => {
    pendingFirstMatch.current = false;
    setQuery("");
    void runSearch("", `::${options.matchCase ? "C" : ""}${options.wholeWord ? "W" : ""}::${pagesKey}`);
    inputRef.current?.focus();
  };

  const goTo = useCallback(
    (index: number) => {
      const result = searchResults[index];
      if (!result) return;
      activeIdRef.current = result.id;
      onActiveSearchResultChange(result.id);
      onJumpToSearchResult(result, false);
    },
    [onActiveSearchResultChange, onJumpToSearchResult, searchResults],
  );

  const step = useCallback(
    (delta: 1 | -1) => {
      if (!searchResults.length) {
        // Enter before the first hit goes to it as soon as it is found.
        if (delta === 1 && trimmedQuery) pendingFirstMatch.current = true;
        return;
      }
      const last = searchResults.length - 1;
      if (delta === 1) goTo(activeIndex < last ? activeIndex + 1 : 0);
      else goTo(activeIndex > 0 ? activeIndex - 1 : last);
    },
    [activeIndex, goTo, searchResults.length, trimmedQuery],
  );

  useEffect(() => {
    if (!pendingFirstMatch.current || !searchResults.length || !activeViewer.isActive || !visible) return;
    pendingFirstMatch.current = false;
    goTo(0);
  }, [searchResults, goTo, activeViewer.isActive, visible]);

  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);
  const shortcutsOn = Boolean(activeViewer.walkthroughId) && activeViewer.isActive;
  useEffect(() => {
    if (!shortcutsOn) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const isFindNext =
        event.key === "F3" ||
        ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "g");
      const isEnter = event.key === "Enter" && !event.isComposing && document.activeElement === inputRef.current;
      if (!isFindNext && !isEnter) return;
      event.preventDefault();
      stepRef.current(event.shiftKey ? -1 : 1);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [shortcutsOn]);

  const selectResult = useCallback(
    (result: RailSearchResult) => {
      activeIdRef.current = result.id;
      onActiveSearchResultChange(result.id);
      onJumpToSearchResult(result, true);
      if (phone) inputRef.current?.blur();
    },
    [onActiveSearchResultChange, onJumpToSearchResult, phone],
  );

  const groups = useMemo(() => {
    const byPage: Array<{ sheetKey: string; sheetNumber: number; rows: Array<{ result: RailSearchResult; index: number }> }> = [];
    searchResults.forEach((result, index) => {
      const open = byPage.at(-1);
      if (open?.sheetKey === result.sheetKey) open.rows.push({ result, index });
      else byPage.push({ sheetKey: result.sheetKey, sheetNumber: result.sheetNumber, rows: [{ result, index }] });
    });
    return byPage;
  }, [searchResults]);

  const hasResults = searchResults.length > 0;
  const tooShort = trimmedQuery.length > 0 && trimmedQuery.length < SEARCH_MIN_QUERY_LENGTH;
  const searchPending = Boolean(trimmedQuery) && !tooShort && (isSearching || trimmedQuery !== searchedQuery);
  let statusText = "";
  if (tooShort) statusText = "Keep typing…";
  else if (hasResults && activeIndex >= 0) statusText = `${activeIndex + 1} of ${searchResults.length}`;
  else if (hasResults) statusText = `${searchResults.length} ${searchResults.length === 1 ? "match" : "matches"}`;
  else if (trimmedQuery) statusText = searchPending ? "Searching…" : "No matches";
  let emptyText = "";
  if (!trimmedQuery) emptyText = "Type a word to search";
  const noMatches = Boolean(trimmedQuery) && !searchPending && !tooShort && !hasResults;

  return (
    <div className={`survey-panel search-text-panel flex h-full flex-col ${phone ? "mobile-search-panel" : ""}`}>
      <div className={`search-text-panel__bar shrink-0 ${phone ? "mobile-search-panel__bar" : ""}`}>
        <div className="relative flex items-center">
          <span className="pointer-events-none absolute left-[10px]">
            <Icon name="search" size={16} color="var(--text-3)" className={undefined} style={undefined} />
          </span>
          <input
            ref={inputRef}
            type="text"
            className="search-text-panel__input"
            value={query}
            aria-label="Search text in PDF"
            placeholder={phone ? "Search text" : "Search text in PDF..."}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => changeQuery(event.target.value)}
            onKeyDown={(event) => {
              // Escape hands the keyboard back to the page; the words, the
              // results and the highlights stay, and the X clears them.
              if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.stopPropagation();
              event.nativeEvent.stopPropagation();
              event.currentTarget.blur();
            }}
          />
          {query ? (
            <button
              type="button"
              className="search-text-panel__icon-button search-text-panel__clear"
              onClick={clearSearch}
              aria-label="Clear search"
              data-tip="Clear search"
            >
              <Icon name="close" size={14} color="var(--text-3)" className={undefined} style={undefined} />
            </button>
          ) : null}
        </div>

        <div role="group" aria-label="Search options" className="search-text-panel__options">
          {(["matchCase", "wholeWord"] as const).map((key) => {
            const label = key === "matchCase" ? "Match case" : "Whole word";
            return (
              <button
                key={key}
                type="button"
                className="search-text-panel__option"
                aria-label={label}
                data-tip={label}
                aria-pressed={options[key]}
                onClick={() => toggleOption(key)}
              >
                {key === "matchCase" ? "Aa" : <span className="underline underline-offset-2">ab</span>}
              </button>
            );
          })}
        </div>

        {/* Always in place, hidden until a word is typed, so the count never moves the list. */}
        <div className="search-text-panel__status" aria-live="polite" style={{ visibility: trimmedQuery ? undefined : "hidden" }}>
          <span className="search-text-panel__count" data-testid="search-result-counter">
            {statusText}
          </span>
          {hasResults && searchPending ? <span className="search-text-panel__pending">Searching…</span> : null}
          {unread > 0 && !searchPending ? (
            <span className="search-text-panel__pending">Couldn’t read {unread} {unread === 1 ? "page" : "pages"}</span>
          ) : null}
          <span className="search-text-panel__steps">
            <button
              type="button"
              className="search-text-panel__icon-button"
              onClick={() => step(-1)}
              disabled={!hasResults}
              aria-label="Previous match (Shift+Enter)"
              data-tip="Previous match (Shift+Enter)"
            >
              <Icon name="chevronUp" size={14} color="currentColor" className={undefined} style={undefined} />
            </button>
            <button
              type="button"
              className="search-text-panel__icon-button"
              onClick={() => step(1)}
              disabled={!hasResults}
              aria-label="Next match (Enter)"
              data-tip="Next match (Enter)"
            >
              <Icon name="chevronDown" size={14} color="currentColor" className={undefined} style={undefined} />
            </button>
          </span>
        </div>
      </div>

      <div
        ref={resultsRef}
        className={`search-text-panel__results app-scrollbar min-h-0 flex-1 overflow-y-auto ${phone ? "mobile-search-panel__results" : ""}`}
        role={hasResults ? "listbox" : undefined}
        aria-label={hasResults ? "Search results" : undefined}
      >
        {searchPending && !hasResults ? <PanelRowsSkeleton label="Searching…" className="px-3 py-2" /> : null}
        {emptyText ? (
          <div className={phone ? "mobile-search-empty" : "search-text-panel__empty"}>
            {phone ? <span>{emptyText}</span> : emptyText}
          </div>
        ) : null}
        {noMatches ? (
          <div className={phone ? "mobile-search-empty" : "search-text-panel__empty"}>
            <ClearSearch query={trimmedQuery} onClear={clearSearch} center />
          </div>
        ) : null}
        {hasResults && trimmedQuery && !tooShort
          ? groups.map((group) => (
              <div key={`${group.sheetKey}-${group.rows[0]!.index}`} className="search-text-group">
                <div className="search-text-group__header">
                  <span>Page {group.sheetNumber}</span>
                  <span>{group.rows.length}</span>
                </div>
                {group.rows.map(({ result, index }) => (
                  <SearchResultRow
                    key={result.id}
                    result={result}
                    index={index}
                    isActive={result.id === activeSearchResultId}
                    onSelect={selectResult}
                  />
                ))}
              </div>
            ))
          : null}
      </div>
    </div>
  );
}
