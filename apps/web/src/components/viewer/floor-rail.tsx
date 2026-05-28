"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";
import {
  calculateSearchBounds,
  createSnippet,
  deriveSheetEntries,
  normalizeBookmarkSheetInput,
  storageKeyForWalkthrough,
  type RailBookmark,
  type RailSearchResult,
  type SearchRectangle,
  type SheetEntry,
} from "./floor-rail-model";

// Plan 03-09: lazy pdfjs loader. The static `import { pdfjs } from "react-pdf"`
// triggered `pdfjs-dist` module evaluation, which references DOMMatrix at
// module load. Next 16 evaluates client-component module bodies on the server
// during initial RSC render → SSR threw `DOMMatrix is not defined`, Next fell
// back to client-only rendering, and the pin layer's portal targets were not
// in the DOM until 90+ rAF retries had passed (visible as a load-time flash).
// Loading pdfjs only after first interaction sidesteps the SSR evaluation.
type PdfjsModule = typeof import("react-pdf")["pdfjs"];
let pdfjsPromise: Promise<PdfjsModule> | null = null;
let pdfjsResolved: PdfjsModule | null = null;
function getPdfjs(): Promise<PdfjsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("react-pdf").then((mod) => {
      mod.pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      pdfjsResolved = mod.pdfjs;
      return mod.pdfjs;
    });
  }
  return pdfjsPromise;
}

type Props = {
  walkthroughId: string;
  floors: FloorRecord[];
  nodes: NodeRecord[];
  pdfPageCounts: Record<string, number>;
  activePageKey: string | null;
  searchResults: RailSearchResult[];
  activeSearchResultId: string | null;
  onSearchResultsChange: (results: RailSearchResult[]) => void;
  onActiveSearchResultChange: (id: string | null) => void;
  onJump: (floorId: string, pageIndex: number) => void;
  onJumpToSearchResult: (result: RailSearchResult) => void;
};

type RailTabId = "sheets" | "search" | "bookmarks";

type PdfDocumentLike = {
  getPage: (pageNumber: number) => Promise<PdfPageLike>;
  destroy?: () => Promise<void>;
};

type PdfPageLike = {
  getTextContent: () => Promise<{ items?: unknown[] }>;
  getViewport: (input: { scale: number }) => {
    width: number;
    height: number;
    transform: number[];
  };
  render: (input: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number; transform: number[] };
    background?: string;
  }) => { promise: Promise<void>; cancel?: () => void };
};

type TextItemLike = {
  str?: string;
  width?: number;
  height?: number;
  transform?: number[];
};

type PageTextData = {
  text: string;
  items: TextItemLike[];
  ranges: Array<{ start: number; end: number; itemIndex: number }>;
  viewportTransform: number[];
};

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif';
const PDF_DPI_FACTOR = 96 / 72;
const THUMBNAIL_SCALE = 0.18;
const THUMBNAIL_JPEG_QUALITY = 0.72;
const SEARCH_DEBOUNCE_MS = 200;
const RAIL_PANEL_BG = "var(--bg-elev-1)";
const RAIL_HOVER_BG = "var(--bg-elev-2)";
const RAIL_STRONG_HOVER_BG = "var(--surface-hover-strong)";
const RAIL_BORDER = "var(--border-1)";
const RAIL_ACCENT = "var(--accent)";
const RAIL_ACCENT_BG = "var(--accent-bg)";
const RAIL_TEXT = "var(--text-primary)";
const RAIL_TEXT_SECONDARY = "var(--text-secondary)";
const RAIL_TEXT_MUTED = "var(--text-muted)";

const tabs: Array<{ id: RailTabId; label: string; icon: RailIconName }> = [
  { id: "sheets", label: "Sheets", icon: "pages" },
  { id: "search", label: "Search Text", icon: "search" },
  { id: "bookmarks", label: "Bookmarks", icon: "bookmark" },
];

type RailIconName =
  | "pages"
  | "search"
  | "bookmark"
  | "folder"
  | "chevronLeft"
  | "chevronRight"
  | "chevronDown"
  | "chevronUp"
  | "close"
  | "plus"
  | "edit"
  | "trash"
  | "grip";

type BookmarkDropPosition = "before" | "after" | "inside";

type BookmarkDropTarget = {
  id: string;
  position: BookmarkDropPosition;
};

function clampFinite(value: number, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function generateId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function RailIcon({
  name,
  size = 16,
  color = "currentColor",
}: {
  name: RailIconName;
  size?: number;
  color?: string;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    xmlns: "http://www.w3.org/2000/svg",
    "aria-hidden": true,
  };

  switch (name) {
    case "pages":
      return (
        <svg {...common} viewBox="0 0 24 19">
          <rect x="3" y="3" width="9" height="13" rx="1" stroke={color} strokeWidth="1.5" />
          <rect x="12" y="3" width="9" height="13" rx="1" stroke={color} strokeWidth="1.5" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" stroke={color} strokeWidth="1.5" />
          <path d="M16.5 16.5 21 21" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "bookmark":
      return (
        <svg {...common}>
          <path
            d="M19 21 12 16 5 21V5c0-.53.21-1.04.59-1.41C5.96 3.21 6.47 3 7 3h10c.53 0 1.04.21 1.41.59.38.37.59.88.59 1.41v16Z"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "folder":
      return (
        <svg {...common}>
          <path
            d="M3 7.5c0-.83.67-1.5 1.5-1.5h5l2 2h8c.83 0 1.5.67 1.5 1.5v8c0 .83-.67 1.5-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-10Z"
            stroke={color}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "chevronLeft":
      return (
        <svg {...common}>
          <path d="m15 18-6-6 6-6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "chevronRight":
      return (
        <svg {...common}>
          <path d="m9 18 6-6-6-6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "chevronDown":
      return (
        <svg {...common}>
          <path d="m6 9 6 6 6-6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "chevronUp":
      return (
        <svg {...common}>
          <path d="m6 15 6-6 6 6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "close":
      return (
        <svg {...common}>
          <path d="m6 6 12 12M18 6 6 18" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "edit":
      return (
        <svg {...common}>
          <path
            d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "trash":
      return (
        <svg {...common}>
          <path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M10 11v6M14 11v6" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "grip":
      return (
        <svg {...common}>
          <path
            d="M9 5.5h.01M15 5.5h.01M9 12h.01M15 12h.01M9 18.5h.01M15 18.5h.01"
            stroke={color}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

function normalizeTextItem(item: unknown): TextItemLike | null {
  if (!item || typeof item !== "object") return null;
  const entry = item as Record<string, unknown>;
  const str = typeof entry.str === "string" ? entry.str : "";
  const width = typeof entry.width === "number" ? entry.width : 0;
  const height = typeof entry.height === "number" ? entry.height : 0;
  const transform = Array.isArray(entry.transform)
    ? entry.transform.filter((value): value is number => typeof value === "number")
    : null;
  if (!transform || transform.length < 6) return null;
  return { str, width, height, transform };
}

function buildRectanglesForMatch(
  pageData: PageTextData,
  matchStart: number,
  matchLength: number,
): SearchRectangle[] {
  // Always called after loadPageTextData has awaited getPdfjs(), so the
  // resolved module is guaranteed to be cached by the time we get here.
  if (!pdfjsResolved) return [];
  const pdfUtil = pdfjsResolved as unknown as {
    Util: { transform: (m1: number[], m2: number[]) => number[] };
  };
  const matchEnd = matchStart + matchLength;
  const rects: SearchRectangle[] = [];

  for (const range of pageData.ranges) {
    if (range.end <= matchStart) continue;
    if (range.start >= matchEnd) break;

    const textItem = pageData.items[range.itemIndex];
    if (!textItem?.str || !textItem.transform) continue;

    const overlapStart = Math.max(range.start, matchStart);
    const overlapEnd = Math.min(range.end, matchEnd);
    const relativeStart = overlapStart - range.start;
    const relativeLength = overlapEnd - overlapStart;
    if (relativeLength <= 0) continue;

    const glyphCount = Math.max(textItem.str.length, 1);
    const horizontalScale = clampFinite(textItem.width ?? 0, glyphCount * 2) / glyphCount;
    const transformed = pdfUtil.Util.transform(pageData.viewportTransform, textItem.transform);
    const fontHeight =
      Math.hypot(clampFinite(transformed[2]), clampFinite(transformed[3])) ||
      clampFinite(textItem.height ?? 0, 12);

    rects.push({
      x: transformed[4] + horizontalScale * relativeStart,
      y: transformed[5] - fontHeight,
      width: Math.max(horizontalScale * relativeLength, 2),
      height: Math.max(fontHeight, 6),
    });
  }

  return rects;
}

async function loadPdfDocument(
  signedUrl: string,
  cache: Map<string, Promise<PdfDocumentLike>>,
) {
  let promise = cache.get(signedUrl);
  if (!promise) {
    promise = getPdfjs().then(
      (pdfjs) => pdfjs.getDocument(signedUrl).promise as unknown as PdfDocumentLike,
    );
    cache.set(signedUrl, promise);
  }
  return promise;
}

async function loadPageTextData(
  entry: SheetEntry,
  pdfCache: Map<string, Promise<PdfDocumentLike>>,
  pageCache: Map<string, Promise<PageTextData | null>>,
) {
  if (entry.assetFormat !== "pdf" || !entry.signedUrl) return null;
  let promise = pageCache.get(entry.key);
  if (!promise) {
    promise = (async () => {
      const doc = await loadPdfDocument(entry.signedUrl!, pdfCache);
      const page = await doc.getPage(entry.pageIndex + 1);
      const textContent = await page.getTextContent();
      const viewport = page.getViewport({ scale: PDF_DPI_FACTOR });
      const items = (textContent.items ?? [])
        .map(normalizeTextItem)
        .filter((item): item is TextItemLike => item !== null);
      let text = "";
      const ranges: PageTextData["ranges"] = [];

      items.forEach((item, itemIndex) => {
        const str = item.str ?? "";
        const start = text.length;
        text += str;
        ranges.push({ start, end: start + str.length, itemIndex });
      });

      return { text, items, ranges, viewportTransform: viewport.transform };
    })();
    pageCache.set(entry.key, promise);
  }
  return promise;
}

async function renderPdfThumbnail(
  entry: SheetEntry,
  pdfCache: Map<string, Promise<PdfDocumentLike>>,
) {
  if (entry.assetFormat !== "pdf" || !entry.signedUrl) return null;
  const doc = await loadPdfDocument(entry.signedUrl, pdfCache);
  const page = await doc.getPage(entry.pageIndex + 1);
  const viewport = page.getViewport({ scale: THUMBNAIL_SCALE });
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) return null;

  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = viewport.width * dpr;
  canvas.height = viewport.height * dpr;
  context.scale(dpr, dpr);
  context.fillStyle = "#fff";
  context.fillRect(0, 0, viewport.width, viewport.height);

  await page.render({
    canvasContext: context,
    viewport,
    background: "rgb(255, 255, 255)",
  }).promise;

  return {
    src: canvas.toDataURL("image/jpeg", THUMBNAIL_JPEG_QUALITY),
    width: viewport.width,
    height: viewport.height,
  };
}

function highlightSnippet(text: string, matchIndex: number, queryLength: number) {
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

function buildBookmarkTree(bookmarks: RailBookmark[]) {
  const sorted = [...bookmarks].sort((a, b) => a.order - b.order);
  const childrenByParent = new Map<string | null, RailBookmark[]>();
  for (const bookmark of sorted) {
    const parentId = bookmark.parentId ?? null;
    const list = childrenByParent.get(parentId) ?? [];
    list.push(bookmark);
    childrenByParent.set(parentId, list);
  }
  return childrenByParent;
}

function safeReadBookmarks(walkthroughId: string): RailBookmark[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKeyForWalkthrough(walkthroughId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item, index): RailBookmark | null => {
        if (!item || typeof item !== "object") return null;
        const record = item as Partial<RailBookmark>;
        const id = typeof record.id === "string" ? record.id : generateId();
        const name = typeof record.name === "string" ? record.name.trim() : "";
        if (!name) return null;
        return {
          id,
          name,
          type: record.type === "folder" ? "folder" : "bookmark",
          sheetNumber: typeof record.sheetNumber === "number" ? record.sheetNumber : undefined,
          sheetKey: typeof record.sheetKey === "string" ? record.sheetKey : undefined,
          floorId: typeof record.floorId === "string" ? record.floorId : undefined,
          pageIndex: typeof record.pageIndex === "number" ? record.pageIndex : undefined,
          parentId: typeof record.parentId === "string" ? record.parentId : null,
          order: typeof record.order === "number" ? record.order : index,
        };
      })
      .filter((bookmark): bookmark is RailBookmark => bookmark !== null);
  } catch {
    return [];
  }
}

function getBookmarkDropPosition(event: DragEvent<HTMLElement>, isFolder: boolean): BookmarkDropPosition {
  const rect = event.currentTarget.getBoundingClientRect();
  return getBookmarkDropPositionFromRect(rect, event.clientY, isFolder);
}

function getBookmarkDropPositionFromRect(
  rect: DOMRect,
  clientY: number,
  isFolder: boolean,
): BookmarkDropPosition {
  const relativeY = rect.height > 0 ? (clientY - rect.top) / rect.height : 0;
  if (relativeY < 0.28) return "before";
  if (relativeY > 0.72) return "after";
  return isFolder ? "inside" : "after";
}

function collectDescendantBookmarkIds(bookmarks: RailBookmark[], parentId: string) {
  const descendants = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const bookmark of bookmarks) {
      if (
        bookmark.parentId &&
        (bookmark.parentId === parentId || descendants.has(bookmark.parentId)) &&
        !descendants.has(bookmark.id)
      ) {
        descendants.add(bookmark.id);
        changed = true;
      }
    }
  }
  return descendants;
}

function SheetThumbnail({
  entry,
  thumbnail,
  onVisible,
}: {
  entry: SheetEntry;
  thumbnail: { src: string; width: number; height: number } | undefined;
  onVisible: (entry: SheetEntry) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver !== "function") {
      onVisible(entry);
      return;
    }
    const observer = new IntersectionObserver(
      (observed) => {
        if (observed.some((item) => item.isIntersecting)) {
          onVisible(entry);
          observer.disconnect();
        }
      },
      { rootMargin: "220px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [entry, onVisible]);

  const ratio =
    thumbnail?.width && thumbnail.height ? (thumbnail.height / thumbnail.width) * 100 : 129;
  const imageSrc = entry.assetFormat === "pdf" ? thumbnail?.src : entry.signedUrl ?? undefined;

  return (
    <div
      ref={ref}
      className="relative w-full overflow-hidden rounded-[2px] bg-white"
      style={{ paddingBottom: `${ratio}%` }}
    >
      {imageSrc ? (
        <img
          src={imageSrc}
          alt={entry.title}
          className="absolute inset-0 block h-full w-full object-contain"
          draggable={false}
        />
      ) : (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] text-[var(--text-muted)]">
          Loading...
        </div>
      )}
    </div>
  );
}

function SheetsPanel({
  entries,
  activePageKey,
  thumbnails,
  onThumbnailVisible,
  onJump,
}: {
  entries: SheetEntry[];
  activePageKey: string | null;
  thumbnails: Record<string, { src: string; width: number; height: number }>;
  onThumbnailVisible: (entry: SheetEntry) => void;
  onJump: (floorId: string, pageIndex: number) => void;
}) {
  return (
    <div
      className="flex h-full flex-col bg-[var(--bg-chrome)]"
      style={{ fontFamily: FONT_FAMILY }}
    >
      <div className="flex flex-1 flex-col gap-1 overflow-y-auto p-[6px] app-scrollbar">
        {entries.map((entry) => {
          const isSelected = entry.key === activePageKey;
          return (
            <button
              key={entry.key}
              type="button"
              draggable
              onClick={() => onJump(entry.floorId, entry.pageIndex)}
              className="relative cursor-grab rounded-md border p-1 text-left transition-colors active:cursor-grabbing"
              style={{
                background: isSelected ? RAIL_ACCENT_BG : "transparent",
                borderColor: isSelected ? RAIL_ACCENT : "transparent",
              }}
              onMouseEnter={(event) => {
                if (!isSelected) event.currentTarget.style.background = RAIL_PANEL_BG;
              }}
              onMouseLeave={(event) => {
                if (!isSelected) event.currentTarget.style.background = "transparent";
              }}
            >
              <div className="absolute right-[6px] top-[6px] z-[1] flex h-5 w-5 items-center justify-center rounded-full border border-[var(--border-2)] bg-[var(--bg-elev-2)] text-[10px] font-semibold text-[var(--text-secondary)] shadow-[0_1px_2px_rgba(0,0,0,0.3)]">
                {entry.sheetNumber}
              </div>
              <SheetThumbnail
                entry={entry}
                thumbnail={thumbnails[entry.key]}
                onVisible={onThumbnailVisible}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SearchPanel({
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

      const pdfEntries = entries.filter((entry) => entry.assetFormat === "pdf" && entry.signedUrl);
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
      const normalizedIndex = (index + searchResults.length) % searchResults.length;
      const result = searchResults[normalizedIndex];
      onActiveSearchResultChange(result.id);
      onJumpToSearchResult(result);
    },
    [onActiveSearchResultChange, onJumpToSearchResult, searchResults],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isInputFocused = document.activeElement === inputRef.current;
      const isCmdOrCtrlG =
        (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "g";
      if (event.key === "Enter" && isInputFocused) {
        event.preventDefault();
        navigateToIndex(activeIndex + (event.shiftKey ? -1 : 1));
      }
      if (event.key === "F3" || isCmdOrCtrlG) {
        event.preventDefault();
        navigateToIndex(activeIndex + (event.shiftKey ? -1 : 1));
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, navigateToIndex]);

  return (
    <div className="flex h-full flex-col bg-[var(--bg-chrome)]" style={{ fontFamily: FONT_FAMILY }}>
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
            <div className="text-[12px] font-medium text-[var(--text-primary)]">
              <span className="text-[var(--accent)]">{activeIndex >= 0 ? activeIndex + 1 : 0}</span>
              <span className="text-[var(--text-muted)]"> of </span>
              <span className="text-[var(--accent)]">{searchResults.length}</span>
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => navigateToIndex(activeIndex - 1)}
                className="rounded border border-[var(--border-1)] px-2 py-1 hover:bg-[var(--bg-elev-2)]"
                title="Previous match (Shift+Enter)"
              >
                <RailIcon name="chevronUp" size={14} color={RAIL_TEXT_SECONDARY} />
              </button>
              <button
                type="button"
                onClick={() => navigateToIndex(activeIndex + 1)}
                className="rounded border border-[var(--border-1)] px-2 py-1 hover:bg-[var(--bg-elev-2)]"
                title="Next match (Enter)"
              >
                <RailIcon name="chevronDown" size={14} color={RAIL_TEXT_SECONDARY} />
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

      <div ref={resultsRef} className="flex-1 overflow-y-auto p-2 app-scrollbar">
        {isSearching ? (
          <div className="p-5 text-center text-[13px] text-[var(--text-muted)]">
            Searching... ({progress.current}/{progress.total} sheets)
          </div>
        ) : null}
        {!isSearching && query && searchResults.length === 0 ? (
          <div className="px-5 py-10 text-center text-[13px] text-[var(--text-muted)]">No results found</div>
        ) : null}
        {!isSearching && !query ? (
          <div className="px-5 py-10 text-center text-[13px] text-[var(--text-muted)]">
            Enter a search term to find text in the PDF
          </div>
        ) : null}
        {!isSearching && searchResults.length > 0 ? (
          <div className="flex flex-col gap-[2px]">
            {searchResults.map((result, index) => {
              const isActive = result.id === activeSearchResultId;
              return (
                <button
                  key={result.id}
                  type="button"
                  data-result-index={index}
                  onClick={() => {
                    onActiveSearchResultChange(result.id);
                    onJumpToSearchResult(result);
                  }}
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
                      style={{ background: isActive ? RAIL_ACCENT : RAIL_STRONG_HOVER_BG }}
                    >
                      {index + 1}
                    </span>
                    <span className="rounded bg-[var(--accent-bg)] px-[6px] py-[2px] text-[11px] font-semibold text-[#8ab4ff]">
                      Sheet {result.sheetNumber}
                    </span>
                  </div>
                  <div className="overflow-hidden text-[12px] leading-[1.4] text-[var(--text-muted)]">
                    {highlightSnippet(result.snippet, result.snippetMatchIndex, query.trim().length)}
                  </div>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function BookmarkRow({
  bookmark,
  childrenByParent,
  entries,
  expandedFolders,
  isEditMode,
  selectedBookmarkId,
  draggedBookmarkId,
  dropTarget,
  onToggleFolder,
  onSelectBookmark,
  onNavigate,
  onUpdateBookmark,
  onDeleteBookmark,
  onDragStart,
  onDragOverBookmark,
  onDropBookmark,
  onClearDropTarget,
  depth = 0,
}: {
  bookmark: RailBookmark;
  childrenByParent: Map<string | null, RailBookmark[]>;
  entries: SheetEntry[];
  expandedFolders: Set<string>;
  isEditMode: boolean;
  selectedBookmarkId: string | null;
  draggedBookmarkId: string | null;
  dropTarget: BookmarkDropTarget | null;
  onToggleFolder: (id: string) => void;
  onSelectBookmark: (id: string) => void;
  onNavigate: (bookmark: RailBookmark) => void;
  onUpdateBookmark: (id: string, updates: Partial<RailBookmark>) => void;
  onDeleteBookmark: (id: string) => void;
  onDragStart: (
    id: string,
    event: ReactMouseEvent<HTMLElement>,
  ) => void;
  onDragOverBookmark: (id: string, position: BookmarkDropPosition) => void;
  onDropBookmark: (targetId: string, position: BookmarkDropPosition) => void;
  onClearDropTarget: () => void;
  depth?: number;
}) {
  const [editName, setEditName] = useState(bookmark.name);
  const [editSheet, setEditSheet] = useState(
    bookmark.sheetNumber ? String(bookmark.sheetNumber) : "",
  );
  const isFolder = bookmark.type === "folder";
  const isExpanded = expandedFolders.has(bookmark.id);
  const isSelected = selectedBookmarkId === bookmark.id;
  const children = childrenByParent.get(bookmark.id) ?? [];
  const activeDropPosition = dropTarget?.id === bookmark.id ? dropTarget.position : null;

  function saveSheet() {
    if (isFolder) return;
    const normalized = normalizeBookmarkSheetInput(editSheet, entries.length);
    const sheetNumber = normalized ? Number.parseInt(normalized, 10) : bookmark.sheetNumber;
    const entry = entries.find((item) => item.sheetNumber === sheetNumber);
    if (!entry) {
      setEditSheet(bookmark.sheetNumber ? String(bookmark.sheetNumber) : "");
      return;
    }
    onUpdateBookmark(bookmark.id, {
      sheetNumber: entry.sheetNumber,
      sheetKey: entry.key,
      floorId: entry.floorId,
      pageIndex: entry.pageIndex,
    });
  }

  return (
    <div>
      <div
        onDragOver={(event) => {
          if (isEditMode && draggedBookmarkId && draggedBookmarkId !== bookmark.id) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            onDragOverBookmark(bookmark.id, getBookmarkDropPosition(event, isFolder));
          }
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            onClearDropTarget();
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          if (draggedBookmarkId && draggedBookmarkId !== bookmark.id) {
            onDropBookmark(bookmark.id, getBookmarkDropPosition(event, isFolder));
          }
        }}
        data-bookmark-row-id={bookmark.id}
        data-bookmark-type={bookmark.type}
        className="relative mb-px flex items-center rounded-md border border-transparent text-[13px] text-[var(--text-primary)] transition-colors"
        style={{
          padding: isEditMode ? "3px 6px" : "5px 8px",
          background:
            activeDropPosition === "inside"
              ? RAIL_ACCENT_BG
              : isSelected
                ? RAIL_ACCENT_BG
                : "transparent",
          borderColor: activeDropPosition === "inside" ? RAIL_ACCENT : "transparent",
          opacity: draggedBookmarkId === bookmark.id ? 0.4 : 1,
          marginLeft: depth > 0 ? "16px" : "0",
          gap: isEditMode ? "6px" : "4px",
        }}
        onMouseEnter={(event) => {
          if (!isSelected && !isEditMode) event.currentTarget.style.background = RAIL_PANEL_BG;
        }}
        onMouseLeave={(event) => {
          if (!isSelected && !isEditMode) event.currentTarget.style.background = "transparent";
        }}
      >
        {activeDropPosition === "before" || activeDropPosition === "after" ? (
          <span
            className="pointer-events-none absolute left-1 right-1 h-[2px] rounded-full"
            style={{
              background: RAIL_ACCENT,
              top: activeDropPosition === "before" ? "-2px" : "auto",
              bottom: activeDropPosition === "after" ? "-2px" : "auto",
            }}
          />
        ) : null}

        {isEditMode ? (
          <button
            type="button"
            onMouseDown={(event) => onDragStart(bookmark.id, event)}
            className="flex h-7 w-5 shrink-0 cursor-grab items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] active:cursor-grabbing"
            aria-label={`Drag ${bookmark.name}`}
            title="Drag to reorder"
          >
            <RailIcon name="grip" size={15} color="currentColor" />
          </button>
        ) : null}

        {isFolder ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onToggleFolder(bookmark.id);
            }}
            className="mr-[6px] flex w-4 shrink-0 items-center justify-center rounded p-[2px] text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)]"
          >
            <RailIcon name={isExpanded ? "chevronDown" : "chevronRight"} size={12} color={RAIL_TEXT_MUTED} />
          </button>
        ) : (
          <span className="w-[27px] shrink-0" />
        )}

        {isEditMode ? (
          <>
            <input
              type="text"
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              onBlur={() => {
                const name = editName.trim();
                if (name && name !== bookmark.name) onUpdateBookmark(bookmark.id, { name });
                else setEditName(bookmark.name);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
                if (event.key === "Escape") {
                  setEditName(bookmark.name);
                  event.currentTarget.blur();
                }
              }}
              className="min-w-0 flex-1 rounded border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-[3px] py-[3px] text-left text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
            {!isFolder ? (
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={editSheet}
                onChange={(event) =>
                  setEditSheet(normalizeBookmarkSheetInput(event.target.value, entries.length))
                }
                onBlur={saveSheet}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                  if (event.key === "Escape") {
                    setEditSheet(bookmark.sheetNumber ? String(bookmark.sheetNumber) : "");
                    event.currentTarget.blur();
                  }
                }}
                className="w-[4.5ch] rounded border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-[3px] py-[3px] text-center text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            ) : (
              <span className="w-[4.5ch]" />
            )}
            <button
              type="button"
              onClick={() => onDeleteBookmark(bookmark.id)}
              className="rounded px-1 py-[2px] hover:bg-[var(--destructive-bg)]"
              aria-label="Delete bookmark"
            >
              <RailIcon name="trash" size={12} color="#ff6b6b" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => {
              onSelectBookmark(bookmark.id);
              if (isFolder) onToggleFolder(bookmark.id);
              else onNavigate(bookmark);
            }}
            className="flex min-w-0 flex-1 items-start text-left"
          >
            {isFolder ? (
              <span className="mr-2 mt-[1px] shrink-0">
                <RailIcon name="folder" size={14} color={RAIL_TEXT_MUTED} />
              </span>
            ) : null}
            <span className="min-w-0 flex-1 break-words leading-tight text-[var(--text-primary)]">
              {bookmark.name}
            </span>
            {!isFolder && bookmark.sheetNumber ? (
              <span className="ml-2 shrink-0 rounded bg-[var(--bg-elev-2)] px-[6px] py-[2px] text-[10px] font-semibold text-[var(--text-muted)]">
                {bookmark.sheetNumber}
              </span>
            ) : null}
          </button>
        )}
      </div>

      {isFolder && isExpanded
        ? children.map((child) => (
            <BookmarkRow
              key={`${child.id}:${child.name}:${child.sheetNumber ?? ""}`}
              bookmark={child}
              childrenByParent={childrenByParent}
              entries={entries}
              expandedFolders={expandedFolders}
              isEditMode={isEditMode}
              selectedBookmarkId={selectedBookmarkId}
              draggedBookmarkId={draggedBookmarkId}
              dropTarget={dropTarget}
              onToggleFolder={onToggleFolder}
              onSelectBookmark={onSelectBookmark}
              onNavigate={onNavigate}
              onUpdateBookmark={onUpdateBookmark}
              onDeleteBookmark={onDeleteBookmark}
              onDragStart={onDragStart}
              onDragOverBookmark={onDragOverBookmark}
              onDropBookmark={onDropBookmark}
              onClearDropTarget={onClearDropTarget}
              depth={depth + 1}
            />
          ))
        : null}
    </div>
  );
}

function BookmarksPanel({
  walkthroughId,
  entries,
  activePageKey,
  onJump,
}: {
  walkthroughId: string;
  entries: SheetEntry[];
  activePageKey: string | null;
  onJump: (floorId: string, pageIndex: number) => void;
}) {
  const [bookmarks, setBookmarks] = useState<RailBookmark[]>(() =>
    safeReadBookmarks(walkthroughId),
  );
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [selectedBookmarkId, setSelectedBookmarkId] = useState<string | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [newBookmarkName, setNewBookmarkName] = useState("");
  const [newBookmarkSheet, setNewBookmarkSheet] = useState("");
  const [groupName, setGroupName] = useState("");
  const [draggedBookmarkId, setDraggedBookmarkId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<BookmarkDropTarget | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const activeEntry =
    entries.find((entry) => entry.key === activePageKey) ?? entries[0] ?? null;
  const childrenByParent = useMemo(() => buildBookmarkTree(bookmarks), [bookmarks]);
  const rootBookmarks = childrenByParent.get(null) ?? [];

  useEffect(() => {
    try {
      window.localStorage.setItem(
        storageKeyForWalkthrough(walkthroughId),
        JSON.stringify(bookmarks),
      );
    } catch {
      // Browser storage can be unavailable in private modes.
    }
  }, [bookmarks, walkthroughId]);

  useEffect(() => {
    const onMouseDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setShowCreateMenu(false);
      }
    };
    if (showCreateMenu) document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [showCreateMenu]);

  const updateBookmark = useCallback((id: string, updates: Partial<RailBookmark>) => {
    setBookmarks((current) =>
      current.map((bookmark) =>
        bookmark.id === id ? { ...bookmark, ...updates } : bookmark,
      ),
    );
  }, []);

  const deleteBookmark = useCallback((id: string) => {
    setBookmarks((current) => {
      const idsToDelete = new Set([id]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const bookmark of current) {
          if (bookmark.parentId && idsToDelete.has(bookmark.parentId) && !idsToDelete.has(bookmark.id)) {
            idsToDelete.add(bookmark.id);
            changed = true;
          }
        }
      }
      return current.filter((bookmark) => !idsToDelete.has(bookmark.id));
    });
  }, []);

  const createBookmark = useCallback(() => {
    const name = newBookmarkName.trim();
    const normalizedSheet = normalizeBookmarkSheetInput(newBookmarkSheet, entries.length);
    const sheetNumber = normalizedSheet ? Number.parseInt(normalizedSheet, 10) : NaN;
    const entry = entries.find((item) => item.sheetNumber === sheetNumber);
    if (!name || !entry) return;

    setBookmarks((current) => [
      ...current,
      {
        id: generateId(),
        name,
        type: "bookmark",
        sheetNumber: entry.sheetNumber,
        sheetKey: entry.key,
        floorId: entry.floorId,
        pageIndex: entry.pageIndex,
        parentId: null,
        order: current.filter((bookmark) => bookmark.parentId === null).length,
      },
    ]);
    setNewBookmarkName("");
    setNewBookmarkSheet("");
    setShowCreateMenu(false);
  }, [entries, newBookmarkName, newBookmarkSheet]);

  const createFolder = useCallback(() => {
    const name = groupName.trim();
    if (!name) return;
    setBookmarks((current) => [
      ...current,
      {
        id: generateId(),
        name,
        type: "folder",
        parentId: null,
        order: current.filter((bookmark) => bookmark.parentId === null).length,
      },
    ]);
    setGroupName("");
    setShowGroupModal(false);
  }, [groupName]);

  const moveBookmark = useCallback(
    (draggedId: string, targetId: string, position: BookmarkDropPosition) => {
      setBookmarks((current) => {
        if (!draggedId || draggedId === targetId) return current;
        const dragged = current.find((bookmark) => bookmark.id === draggedId);
        const target = current.find((bookmark) => bookmark.id === targetId);
        if (!dragged || !target) return current;

        if (dragged.type === "folder") {
          const descendantIds = collectDescendantBookmarkIds(current, dragged.id);
          if (descendantIds.has(target.id)) return current;
        }

        const parentId = position === "inside" ? target.id : target.parentId ?? null;
        if (position === "inside" && target.type !== "folder") return current;

        const siblings = current
          .filter((bookmark) => (bookmark.parentId ?? null) === parentId && bookmark.id !== draggedId)
          .sort((a, b) => a.order - b.order);
        const targetIndex =
          position === "inside"
            ? siblings.length
            : siblings.findIndex((bookmark) => bookmark.id === targetId);
        if (targetIndex === -1) return current;
        siblings.splice(position === "after" ? targetIndex + 1 : targetIndex, 0, {
          ...dragged,
          parentId,
        });
        const orderById = new Map<string, number>();
        siblings.forEach((bookmark, index) => orderById.set(bookmark.id, index));
        return current.map((bookmark) => {
          if (bookmark.id === draggedId) {
            return { ...bookmark, parentId, order: orderById.get(bookmark.id) ?? bookmark.order };
          }
          if ((bookmark.parentId ?? null) === parentId && orderById.has(bookmark.id)) {
            return { ...bookmark, order: orderById.get(bookmark.id)! };
          }
          return bookmark;
        });
      });
      setDraggedBookmarkId(null);
      setDropTarget(null);
      if (position === "inside") {
        setExpandedFolders((current) => new Set(current).add(targetId));
      }
    },
    [],
  );

  const startBookmarkDrag = useCallback((
    draggedId: string,
    event: ReactMouseEvent<HTMLElement>,
  ) => {
    event.preventDefault();
    setDraggedBookmarkId(draggedId);
    setDropTarget(null);

    function updateDropTarget(clientX: number, clientY: number): BookmarkDropTarget | null {
      const element = document.elementFromPoint(clientX, clientY);
      const row = element?.closest<HTMLElement>("[data-bookmark-row-id]");
      const id = row?.dataset.bookmarkRowId;
      if (!row || !id || id === draggedId) {
        setDropTarget(null);
        return null;
      }
      const position = getBookmarkDropPositionFromRect(
        row.getBoundingClientRect(),
        clientY,
        row.dataset.bookmarkType === "folder",
      );
      const nextTarget = { id, position };
      setDropTarget(nextTarget);
      return nextTarget;
    }

    function finishDrag(target: BookmarkDropTarget | null) {
      if (target) moveBookmark(draggedId, target.id, target.position);
      else {
        setDraggedBookmarkId(null);
        setDropTarget(null);
      }
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    }

    function handleMouseMove(moveEvent: globalThis.MouseEvent) {
      moveEvent.preventDefault();
      updateDropTarget(moveEvent.clientX, moveEvent.clientY);
    }

    function handleMouseUp(upEvent: globalThis.MouseEvent) {
      finishDrag(updateDropTarget(upEvent.clientX, upEvent.clientY));
    }

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp, { once: true });
  }, [moveBookmark]);

  const navigateBookmark = useCallback(
    (bookmark: RailBookmark) => {
      const entry =
        (bookmark.sheetKey ? entries.find((item) => item.key === bookmark.sheetKey) : null) ??
        (bookmark.sheetNumber
          ? entries.find((item) => item.sheetNumber === bookmark.sheetNumber)
          : null);
      if (entry) onJump(entry.floorId, entry.pageIndex);
    },
    [entries, onJump],
  );

  return (
    <div className="flex h-full flex-col bg-[var(--bg-chrome)]" style={{ fontFamily: FONT_FAMILY }}>
      <div className="flex items-center justify-between border-b border-[var(--border-1)] bg-[var(--bg-chrome)] p-3">
        <h3 className="m-0 text-[13px] font-semibold text-[var(--text-primary)]">Bookmarks</h3>
        <button
          type="button"
          onClick={() => setIsEditMode((current) => !current)}
          className="flex items-center gap-1 rounded-md px-[10px] py-[6px] text-[12px] font-medium text-white"
          style={{ background: isEditMode ? RAIL_ACCENT : RAIL_HOVER_BG }}
        >
          <RailIcon name="edit" size={12} color={RAIL_TEXT_MUTED} />
          {isEditMode ? "Done" : "Edit"}
        </button>
      </div>

      <div className="relative flex-1 overflow-y-auto p-2 app-scrollbar">
        {rootBookmarks.length === 0 ? (
          <div className="px-5 py-10 text-center text-[13px] text-[var(--text-muted)]">
            No bookmarks yet. Create one to get started.
          </div>
        ) : (
          rootBookmarks.map((bookmark) => (
            <BookmarkRow
              key={`${bookmark.id}:${bookmark.name}:${bookmark.sheetNumber ?? ""}`}
              bookmark={bookmark}
              childrenByParent={childrenByParent}
              entries={entries}
              expandedFolders={expandedFolders}
              isEditMode={isEditMode}
              selectedBookmarkId={selectedBookmarkId}
              draggedBookmarkId={draggedBookmarkId}
              dropTarget={dropTarget}
              onToggleFolder={(id) =>
                setExpandedFolders((current) => {
                  const next = new Set(current);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                })
              }
              onSelectBookmark={setSelectedBookmarkId}
              onNavigate={navigateBookmark}
              onUpdateBookmark={updateBookmark}
              onDeleteBookmark={deleteBookmark}
              onDragStart={startBookmarkDrag}
              onDragOverBookmark={(id, position) => setDropTarget({ id, position })}
              onDropBookmark={(targetId, position) => {
                if (draggedBookmarkId) moveBookmark(draggedBookmarkId, targetId, position);
              }}
              onClearDropTarget={() => setDropTarget(null)}
            />
          ))
        )}
      </div>

      <div className="border-t border-[var(--border-1)] bg-[var(--bg-chrome)] p-3">
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setShowCreateMenu((current) => !current);
              if (activeEntry) setNewBookmarkSheet(String(activeEntry.sheetNumber));
            }}
            className="flex w-full items-center justify-center gap-[6px] rounded-md bg-[var(--accent)] px-3 py-2 text-[13px] font-medium text-white hover:brightness-110"
          >
            <RailIcon name="plus" size={14} color={RAIL_TEXT_MUTED} />
            Add Bookmark
          </button>

          {showCreateMenu ? (
            <div className="absolute bottom-full left-0 right-0 z-[1000] mb-1 rounded-lg border border-[var(--border-2)] bg-[var(--bg-elev-1)] p-1 shadow-[0_4px_12px_rgba(0,0,0,0.28)]">
              <button
                type="button"
                onClick={() => {
                  setShowGroupModal(true);
                  setShowCreateMenu(false);
                }}
                className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
              >
                <RailIcon name="folder" size={14} color={RAIL_TEXT_MUTED} />
                New Bookmark Group
              </button>
              <div className="border-t border-[var(--border-1)] px-3 py-2">
                <input
                  type="text"
                  placeholder="Bookmark name"
                  value={newBookmarkName}
                  onChange={(event) => setNewBookmarkName(event.target.value)}
                  className="mb-2 w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] px-[10px] py-2 text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
                />
                <input
                  type="text"
                  placeholder="Sheet number"
                  value={newBookmarkSheet}
                  onChange={(event) =>
                    setNewBookmarkSheet(normalizeBookmarkSheetInput(event.target.value, entries.length))
                  }
                  inputMode="numeric"
                  pattern="[0-9]*"
                  className="mb-2 w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] px-[10px] py-2 text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (activeEntry) setNewBookmarkSheet(String(activeEntry.sheetNumber));
                  }}
                  className="mb-2 w-full rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-[6px] text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover-strong)]"
                >
                  Current Sheet
                </button>
                <button
                  type="button"
                  onClick={createBookmark}
                  className="w-full rounded bg-[var(--accent)] px-3 py-[6px] text-[12px] font-medium text-white hover:brightness-110"
                >
                  Create Bookmark
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {showGroupModal ? (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-[rgba(0,0,0,0.7)]"
          onClick={() => setShowGroupModal(false)}
        >
          <div
            className="w-[90%] max-w-[420px] rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6 shadow-[0_8px_32px_rgba(0,0,0,0.4)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between">
              <h3 className="m-0 text-[18px] font-semibold text-[var(--text-primary)]">
                Create Bookmark Group
              </h3>
              <button
                type="button"
                onClick={() => setShowGroupModal(false)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)]"
              >
                <RailIcon name="close" size={18} color={RAIL_TEXT_MUTED} />
              </button>
            </div>
            <label className="mb-2 block text-[13px] font-medium text-[var(--text-muted)]">
              Group Name
            </label>
            <input
              type="text"
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="Enter bookmark group name"
              autoFocus
              className="mb-5 w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 py-[10px] text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGroupModal(false)}
                className="rounded-md border border-[var(--border-2)] px-3 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={createFolder}
                className="rounded-md bg-[var(--accent)] px-3 py-2 text-[13px] font-medium text-white hover:brightness-110"
              >
                Create Group
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function FloorRail({
  walkthroughId,
  floors,
  nodes,
  pdfPageCounts,
  activePageKey,
  searchResults,
  activeSearchResultId,
  onSearchResultsChange,
  onActiveSearchResultChange,
  onJump,
  onJumpToSearchResult,
}: Props) {
  const entries = useMemo(
    () => deriveSheetEntries(floors, nodes, pdfPageCounts),
    [floors, nodes, pdfPageCounts],
  );
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [activeTab, setActiveTab] = useState<RailTabId>("sheets");
  const [hoveredTabId, setHoveredTabId] = useState<RailTabId | null>(null);
  const [thumbnails, setThumbnails] = useState<Record<string, { src: string; width: number; height: number }>>({});
  const loadingThumbsRef = useRef<Set<string>>(new Set());
  const caches = useMemo(
    () => ({
      pdf: new Map<string, Promise<PdfDocumentLike>>(),
      pageText: new Map<string, Promise<PageTextData | null>>(),
    }),
    [],
  );

  useEffect(() => {
    caches.pageText.clear();
    loadingThumbsRef.current.clear();
    queueMicrotask(() => setThumbnails({}));
  }, [caches, floors]);

  useEffect(() => {
    setHoveredTabId(null);
  }, [activeTab, isCollapsed]);

  const handleThumbnailVisible = useCallback(
    (entry: SheetEntry) => {
      if (entry.assetFormat !== "pdf") return;
      if (thumbnails[entry.key] || loadingThumbsRef.current.has(entry.key)) return;
      loadingThumbsRef.current.add(entry.key);
      renderPdfThumbnail(entry, caches.pdf)
        .then((thumbnail) => {
          if (!thumbnail) return;
          setThumbnails((current) => ({ ...current, [entry.key]: thumbnail }));
        })
        .catch(() => {
          // Keep the loading placeholder if PDF.js cannot create a thumbnail.
        })
        .finally(() => {
          loadingThumbsRef.current.delete(entry.key);
        });
    },
    [caches.pdf, thumbnails],
  );

  if (entries.length === 0) return null;

  return (
    <aside
      data-testid="floor-rail"
      data-open={!isCollapsed}
      // relative z-50 so the rail paints OVER the pin popup (popup is z-10
      // and lives in the sibling `[data-popup-portal]` container; the popup
      // is intentionally allowed to extend leftward into rail territory and
      // be visually covered).
      className="relative z-50 flex h-full shrink-0 flex-col border-r border-[var(--border-1)] bg-[var(--bg-chrome)] transition-[width] duration-200 ease-out"
      style={{
        width: isCollapsed ? "48px" : "272px",
        fontFamily: FONT_FAMILY,
      }}
    >
      <div className="flex justify-end border-b border-[var(--border-1)] bg-[var(--bg-chrome)] p-2">
        <button
          type="button"
          onClick={() => {
            setHoveredTabId(null);
            setIsCollapsed((current) => !current);
          }}
          className="flex items-center justify-center rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)]"
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <RailIcon
            name={isCollapsed ? "chevronRight" : "chevronLeft"}
            size={isCollapsed ? 20 : 16}
            color={RAIL_TEXT_MUTED}
          />
        </button>
      </div>

      {!isCollapsed ? (
        <>
          <div className="flex overflow-x-auto border-b border-[var(--border-1)] bg-[var(--bg-chrome)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="flex min-w-[70px] flex-1 flex-col items-center gap-1 whitespace-nowrap border-b-2 px-2 py-[10px] text-[11px] transition-all"
                  style={{
                    background: "transparent",
                    borderBottomColor: "transparent",
                    color: isActive ? RAIL_TEXT : RAIL_TEXT_MUTED,
                    fontWeight: isActive ? 500 : 400,
                  }}
                  onMouseEnter={(event) => {
                    if (!isActive) event.currentTarget.style.background = RAIL_PANEL_BG;
                  }}
                  onMouseLeave={(event) => {
                    if (!isActive) event.currentTarget.style.background = "transparent";
                  }}
                >
                  <RailIcon name={tab.icon} size={16} color={isActive ? RAIL_ACCENT : RAIL_TEXT_MUTED} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-chrome)]">
            <div className={activeTab === "sheets" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <SheetsPanel
                entries={entries}
                activePageKey={activePageKey}
                thumbnails={thumbnails}
                onThumbnailVisible={handleThumbnailVisible}
                onJump={onJump}
              />
            </div>
            <div className={activeTab === "search" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <SearchPanel
                entries={entries}
                searchResults={searchResults}
                activeSearchResultId={activeSearchResultId}
                onSearchResultsChange={onSearchResultsChange}
                onActiveSearchResultChange={onActiveSearchResultChange}
                onJumpToSearchResult={onJumpToSearchResult}
                pdfCache={caches.pdf}
                pageTextCache={caches.pageText}
              />
            </div>
            <div className={activeTab === "bookmarks" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <BookmarksPanel
                key={walkthroughId}
                walkthroughId={walkthroughId}
                entries={entries}
                activePageKey={activePageKey}
                onJump={onJump}
              />
            </div>
          </div>
        </>
      ) : (
        <div className="relative flex flex-col gap-1 bg-[var(--bg-chrome)] p-2">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
            <div
              key={tab.id}
              className="relative"
              onMouseEnter={() => setHoveredTabId(tab.id)}
              onMouseLeave={() => setHoveredTabId(null)}
            >
              <button
                type="button"
                onClick={() => {
                  setHoveredTabId(null);
                  setIsCollapsed(false);
                  setActiveTab(tab.id);
                }}
                className="flex h-10 w-full items-center justify-center rounded-md p-0 hover:bg-[var(--bg-elev-2)]"
                aria-label={tab.label}
              >
                <RailIcon name={tab.icon} size={23} color={isActive ? RAIL_ACCENT : RAIL_TEXT_MUTED} />
              </button>
              {hoveredTabId === tab.id ? (
                <div className="pointer-events-none absolute left-full top-1/2 z-[1000] ml-2 -translate-y-1/2 whitespace-nowrap rounded border border-[var(--border-1)] bg-[var(--bg-chrome)] px-[10px] py-[6px] text-[12px] text-[var(--text-primary)] shadow-[0_2px_8px_rgba(0,0,0,0.3)]">
                  {tab.label}
                </div>
              ) : null}
            </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}
