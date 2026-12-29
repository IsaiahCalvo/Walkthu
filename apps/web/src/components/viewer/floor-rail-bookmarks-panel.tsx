"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { PanelRowsSkeleton } from "@/components/skeleton/skeleton";
import SurveyBookmarksPanel from "@/vendor/survey-viewer/src/sidebar/BookmarksPanel";
import {
  bookmarkDeleteMessage,
  removeBookmarkWithDescendants,
  restoreRemovedBookmarks,
} from "@/vendor/survey-viewer/src/utils/bookmarkDeleteUndo";
import { noteContextMenuPress } from "@/vendor/survey-viewer/src/utils/listContextMenu";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { hasNameConflict } from "@/vendor/survey-viewer/src/viewerShared";
import { normalizeBookmarkRecords } from "./floor-rail-bookmark-records";
import {
  findBookmarkEntry,
  generateBookmarkId,
  safeReadBookmarks,
  storageKeyForWalkthrough,
  type RailBookmark,
  type SheetEntry,
} from "./floor-rail-model";
import type { PdfDocumentLike } from "./floor-rail-pdf";
import { addOutline, filesToRead, noteFileRead, readOutline } from "./floor-rail-pdf-outline";
import { useSidePanelActionsHost } from "./side-panel-head";
import { usePhoneWidth } from "./use-phone-width";
import "./survey-panels.css";

/** A bookmark as Survey's panel holds it: `pageIds` are page numbers. */
type SurveyBookmark = {
  id: string;
  name: string;
  type: "bookmark" | "folder";
  pageIds: number[];
  parentId: string | null;
  order: number;
};
type SurveyBookmarkChange = Partial<Omit<SurveyBookmark, "id">>;

const Panel = SurveyBookmarksPanel as unknown as ComponentType<{
  bookmarks: SurveyBookmark[];
  onBookmarkCreate: (bookmark: SurveyBookmarkChange & { id?: string }) => void;
  onBookmarkUpdate: (id: string, updates: SurveyBookmarkChange) => void;
  onBookmarkDelete: (id: string) => void;
  onNavigateToPage: (page: number | null) => void;
  pageNum: number;
  numPages: number;
  mobileMode: boolean;
  draftKey: string;
  headActionsHost: HTMLElement | null;
}>;

const kindOf = (type: RailBookmark["type"]) => (type === "folder" ? "bookmark group" : "bookmark");

/** Whether `name` can be this kind's name; says why not, in Survey's words. */
function nameIsFree(rows: RailBookmark[], name: string, type: RailBookmark["type"], ignoreId?: string) {
  const taken = hasNameConflict(rows, name, {
    predicate: (row: RailBookmark) => row.type === type,
    ignoreId,
  });
  if (taken) showToast(`A ${kindOf(type)} with this name already exists. Please choose a different name.`, "error");
  return !taken;
}

/** Where a page number lands, kept with the bookmark so it follows its page when pages move. */
function pagePlace(page: number | undefined, entries: SheetEntry[]) {
  const entry = page ? entries.find((one) => one.sheetNumber === page) : undefined;
  return {
    sheetNumber: entry?.sheetNumber,
    sheetKey: entry?.key,
    floorId: entry?.floorId,
    pageIndex: entry?.pageIndex,
  };
}

/**
 * Survey's own Bookmarks panel (KAL-990) over this walk's bookmarks, which this
 * browser keeps. A PDF's own bookmarks join them the first time the panel shows.
 */
export function BookmarksPanel({
  walkthroughId,
  entries,
  activePageKey,
  isActive,
  pdfCache,
  onJump,
}: {
  walkthroughId: string;
  entries: SheetEntry[];
  activePageKey: string | null;
  isActive: boolean;
  pdfCache: Map<string, Promise<PdfDocumentLike>>;
  onJump: (floorId: string, pageIndex: number) => void;
}) {
  const [rows, setRows] = useState<RailBookmark[]>(() => normalizeBookmarkRecords(safeReadBookmarks(walkthroughId)));
  // The panel can send many changes in one go (a drop renumbers every row),
  // so each one builds on the last, not on the last render.
  const latest = useRef(rows);
  const change = useCallback((next: RailBookmark[]) => {
    latest.current = next;
    setRows(next);
    try {
      window.localStorage.setItem(storageKeyForWalkthrough(walkthroughId), JSON.stringify(next));
    } catch {
      // Browser storage can be unavailable in private modes.
    }
  }, [walkthroughId]);
  // Another tab of this browser keeps the same list. Without its changes here,
  // this tab's next one wrote over them (KAL-1048).
  useEffect(() => {
    const onOtherTab = ({ key, newValue }: StorageEvent) => {
      if (key !== storageKeyForWalkthrough(walkthroughId) || newValue === null) return;
      latest.current = normalizeBookmarkRecords(safeReadBookmarks(walkthroughId));
      setRows(latest.current);
    };
    window.addEventListener("storage", onOtherTab);
    return () => window.removeEventListener("storage", onOtherTab);
  }, [walkthroughId]);

  // The files whose own bookmarks have not been taken in here yet.
  const [reading, setReading] = useState(() => filesToRead(walkthroughId, entries).length > 0);
  const files = useMemo(() => filesToRead(walkthroughId, entries), [entries, walkthroughId]);
  const filesKey = files.map((entry) => entry.assetId).join();
  const latestFiles = useRef(files);
  useEffect(() => {
    latestFiles.current = files;
  }, [files]);
  useEffect(() => {
    if (!isActive || !filesKey) return;
    let live = true;
    void (async () => {
      for (const entry of latestFiles.current) {
        const outline = await readOutline(entry, pdfCache);
        if (!live) return;
        // A file that would not open is asked again next time.
        if (!outline) continue;
        noteFileRead(walkthroughId, entry);
        if (outline.length) change(addOutline(latest.current, outline, entry.floorId));
      }
      setReading(false);
    })();
    return () => {
      live = false;
    };
  }, [change, filesKey, isActive, pdfCache, walkthroughId]);

  const bookmarks = useMemo<SurveyBookmark[]>(
    () =>
      rows.map((row) => {
        const page = row.type === "folder" ? undefined : findBookmarkEntry(row, entries)?.sheetNumber;
        return {
          id: row.id,
          name: row.name,
          type: row.type,
          pageIds: page ? [page] : [],
          parentId: row.parentId,
          order: row.order,
        };
      }),
    [entries, rows],
  );

  const create = (bookmark: SurveyBookmarkChange & { id?: string }) => {
    const type = bookmark.type === "folder" ? "folder" : "bookmark";
    const name = bookmark.name?.trim() ?? "";
    if (!name) {
      showToast(`Please enter a ${kindOf(type)} name.`, "warn");
      return;
    }
    const current = latest.current;
    if (!nameIsFree(current, name, type)) return;
    const parentId = bookmark.parentId ?? null;
    const siblings = current.filter((row) => row.parentId === parentId);
    change([
      ...current,
      {
        id: bookmark.id ?? generateBookmarkId(),
        name,
        type,
        ...(type === "bookmark" ? pagePlace(bookmark.pageIds?.[0], entries) : null),
        parentId,
        order: bookmark.order ?? Math.max(-1, ...siblings.map((row) => row.order)) + 1,
      },
    ]);
  };

  const update = (id: string, updates: SurveyBookmarkChange) => {
    const current = latest.current;
    const target = current.find((row) => row.id === id);
    if (!target) return;
    const next = { ...target };
    if (updates.name !== undefined) {
      const name = updates.name.trim();
      if (!name) {
        showToast(`${target.type === "folder" ? "Bookmark group" : "Bookmark"} name cannot be empty.`, "warn");
        return;
      }
      if (!nameIsFree(current, name, target.type, id)) return;
      next.name = name;
    }
    if (updates.pageIds) Object.assign(next, pagePlace(updates.pageIds[0], entries));
    if (updates.parentId !== undefined) next.parentId = updates.parentId;
    if (updates.order !== undefined) next.order = updates.order;
    change(current.map((row) => (row.id === id ? next : row)));
  };

  const remove = (id: string) => {
    const { next, removed } = removeBookmarkWithDescendants(latest.current, id);
    if (!removed.length) return;
    change(next);
    showToast(bookmarkDeleteMessage(removed), "info", {
      action: {
        label: "Undo",
        id: `bookmark:${id}`,
        onClick: () => change(restoreRemovedBookmarks(latest.current, removed)),
      },
    });
  };

  const goToPage = (page: number | null) => {
    const entry = entries.find((one) => one.sheetNumber === page);
    if (entry) onJump(entry.floorId, entry.pageIndex);
  };

  const phone = usePhoneWidth();
  const headActionsHost = useSidePanelActionsHost();
  // A right press on a name puts the cursor in it; this tells that apart from
  // a name being typed in, so the row's menu opens (utils/listContextMenu.js).
  useEffect(() => {
    const onPress = (event: MouseEvent) => {
      if (event.button === 2 || event.ctrlKey) noteContextMenuPress(document.activeElement);
    };
    window.addEventListener("mousedown", onPress, true);
    return () => window.removeEventListener("mousedown", onPress, true);
  }, []);
  const waiting = reading && rows.length === 0;
  return (
    <div className="survey-panel contents">
      {waiting ? <PanelRowsSkeleton label="Loading bookmarks…" className="px-1" /> : null}
      <div className={waiting ? "hidden" : "contents"}>
        <Panel
          bookmarks={bookmarks}
          onBookmarkCreate={create}
          onBookmarkUpdate={update}
          onBookmarkDelete={remove}
          onNavigateToPage={goToPage}
          pageNum={(entries.find((entry) => entry.key === activePageKey) ?? entries[0])?.sheetNumber ?? 1}
          numPages={entries.length}
          mobileMode={phone}
          draftKey={walkthroughId}
          headActionsHost={phone ? null : headActionsHost}
        />
      </div>
    </div>
  );
}
