"use client";
import "./survey/sidebar/searchTextPanel.css";
import {useTooltip} from "./survey/tabs/Tooltip";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  calculateSearchBounds,
  createSnippet,
  type RailSearchResult,
  type SheetEntry,
} from "./floor-rail-model";
import {
  buildRectanglesForMatch,
  resolveMatchLineHeight,
  loadPageTextData,
  type PageTextData,
  type PdfDocumentLike,
} from "./floor-rail-pdf";
import { RailIcon } from "./floor-rail-icons";
import { useViewerActiveState } from "./viewer-active-state";

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif';
const SEARCH_DEBOUNCE_MS = 120;
function highlightSnippet(
  text: string,
  matchIndex: number,
  queryLength: number,
) {
  if (matchIndex < 0 || queryLength <= 0) return text;
  return (
    <>
      {text.slice(0, matchIndex)}
      <strong className="search-text-result__match">
        {text.slice(matchIndex, matchIndex + queryLength)}
      </strong>
      {text.slice(matchIndex + queryLength)}
    </>
  );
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
    <div role="option" aria-selected={isActive} tabIndex={-1} data-result-index={index} data-result-page={result.sheetNumber} className={`search-text-result${isActive?" is-active":""}`} onClick={()=>onSelect(result)}>
      {highlightSnippet(result.snippet,result.snippetMatchIndex,queryLength||result.length)}
    </div>
  );
});

export function SearchPanel({
  isOpen=true,
  entries,
  searchResults,
  activeSearchResultId,
  onSearchResultsChange,
  onActiveSearchResultChange,
  onJumpToSearchResult,
  pdfCache,
  pageTextCache,
}: {
  isOpen?:boolean;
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
  const tip=useTooltip();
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
  const groups=useMemo(()=>{
    const out:{sheetNumber:number;rows:{result:RailSearchResult;index:number}[]}[]=[];
    searchResults.forEach((result,index)=>{const last=out.at(-1);if(last?.sheetNumber===result.sheetNumber)last.rows.push({result,index});else out.push({sheetNumber:result.sheetNumber,rows:[{result,index}]});});
    return out;
  },[searchResults]);
  useEffect(()=>{if(isOpen&&activeViewer.isActive){inputRef.current?.focus({preventScroll:true});inputRef.current?.select();}},[isOpen,activeViewer.isActive]);

  useEffect(() => {
    const runId = searchRunRef.current + 1;
    searchRunRef.current = runId;

    const timer = window.setTimeout(async () => {
      if (normalizedQuery.length < 2) {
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
            lineHeight: resolveMatchLineHeight(pageData, matchIndex, normalizedQuery.length),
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

  const hasResults=searchResults.length>0;
  const status=query.trim().length===1?"Keep typing…":isSearching&&!hasResults?"Searching…":!hasResults?"No matches":`${Math.max(0,activeIndex+1)} of ${searchResults.length}`;
  return <div className="survey-search-panel flex h-full flex-col bg-[var(--bg-chrome)]" style={{fontFamily:FONT_FAMILY}}>
    <div className="search-text-panel__bar shrink-0 border-b border-[var(--border-1)] px-3 pt-3">
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute left-[10px] text-[var(--text-muted)]"><RailIcon name="search" size={16}/></span>
        <input ref={inputRef} type="text" className="search-text-panel__input h-[25px] w-full rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] pl-9 pr-[30px] text-[13px] text-[var(--text-secondary)] outline-none" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search text in PDF..." aria-label="Search text in PDF" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}/>
        {query?<button type="button" className="search-text-panel__icon-button search-text-panel__clear" onClick={clearSearch} aria-label="Clear search" {...tip("Clear search","below")}><RailIcon name="close" size={14}/></button>:null}
      </div>
      <div className="search-text-panel__status" aria-live="polite" hidden={!query&&!hasResults}>
        <span className="search-text-panel__count" data-testid="search-result-counter">{status}</span>
        {hasResults&&isSearching?<span className="search-text-panel__pending">Searching…</span>:null}
        <span className="search-text-panel__steps">
          <button type="button" className="search-text-panel__icon-button" onClick={()=>navigateToIndex(activeIndex-1)} disabled={!hasResults} aria-label="Previous match (Shift+Enter)" {...tip("Previous match (Shift+Enter)","below")}><RailIcon name="chevronUp" size={14}/></button>
          <button type="button" className="search-text-panel__icon-button" onClick={()=>navigateToIndex(activeIndex+1)} disabled={!hasResults} aria-label="Next match (Enter)" {...tip("Next match (Enter)","below")}><RailIcon name="chevronDown" size={14}/></button>
        </span>
      </div>
      {!query&&!hasResults?<div className="h-3"/>:null}
    </div>
    <div ref={resultsRef} className="search-text-panel__results min-h-0 flex-1 overflow-y-auto app-scrollbar" role={hasResults?"listbox":undefined} aria-label={hasResults?"Search results":undefined}>
      {isSearching&&!hasResults?<div className="search-text-panel__empty" role="status">Searching… ({progress.current}/{progress.total} pages)</div>:null}
      {!isSearching&&query.trim().length>=2&&!hasResults?<div className="search-text-panel__empty">No matches for “{query.trim()}”</div>:null}
      {!query&&!hasResults?<div className="search-text-panel__empty">Type a word to search</div>:null}
      {groups.map(group=><div className="search-text-group" key={`${group.sheetNumber}-${group.rows[0].index}`}>
        <div className="search-text-group__header"><span>Page {group.sheetNumber}</span><span>{group.rows.length}</span></div>
        {group.rows.map(({result,index})=><SearchResultRow key={result.id} result={result} index={index} isActive={index===activeIndex} queryLength={query.trim().length} onSelect={selectResult}/>)}</div>)}
    </div>
  </div>;
}
