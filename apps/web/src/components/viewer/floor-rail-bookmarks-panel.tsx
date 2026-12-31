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
import { addFileBookmarks, bookmarkFilesRead, changeBookmarks, getBookmarks, useBookmarks } from "./bookmarks/bookmarks-store";
import {
  findBookmarkEntry,
  generateBookmarkId,
  type RailBookmark,
  type SheetEntry,
} from "./floor-rail-model";
import type { PdfDocumentLike } from "./floor-rail-pdf";
import { filesToRead, outlineRows, readOutline } from "./floor-rail-pdf-outline";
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
  /** Only the panel that shows answers Back: the phone's sheet keeps them all mounted. */
  isActive: boolean;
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
 * Survey's own Bookmarks panel (KAL-990) over this walk's bookmarks, the same
 * for everyone who opens it (bookmarks/bookmarks-store.ts). A PDF's own
 * bookmarks join them the first time the panel shows.
 */
export function BookmarksPanel({
  walkthroughId,
  entries,
  activePageKey,
  isActive,
  pdfCache,
  onJump,
  shared = false,
  canWrite = false,
}: {
  walkthroughId: string;
  entries: SheetEntry[];
  activePageKey: string | null;
  isActive: boolean;
  pdfCache: Map<string, Promise<PdfDocumentLike>>;
  onJump: (floorId: string, pageIndex: number) => void;
  /** False on a guest link: its bookmarks stay in this browser. */
  shared?: boolean;
  /** False for a person who may only look: theirs stay in this browser too. */
  canWrite?: boolean;
}) {
  const { rows, ready } = useBookmarks(walkthroughId, { shown: isActive, shared, mayWrite: canWrite });
  const change = useCallback(
    (next: (rows: RailBookmark[]) => RailBookmark[]) => changeBookmarks(walkthroughId, next),
    [walkthroughId],
  );

  // The files whose own bookmarks have not been taken in yet. `rows` changes
  // when one is.
  const files = useMemo(
    () => (ready ? filesToRead(bookmarkFilesRead(walkthroughId), entries) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, ready, rows, walkthroughId],
  );
  // A file that would not open is asked again next time, not now.
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const filesKey = files.map((entry) => entry.assetId).filter((id) => !failed.has(id!)).join();
  const latestFiles = useRef(files);
  useEffect(() => {
    latestFiles.current = files;
  }, [files]);
  useEffect(() => {
    if (!isActive || !filesKey) return;
    let live = true;
    void (async () => {
      const missed: string[] = [];
      for (const entry of latestFiles.current) {
        const outline = await readOutline(entry, pdfCache);
        if (!live) return;
        if (outline) addFileBookmarks(walkthroughId, entry.assetId!, outlineRows(getBookmarks(walkthroughId).rows, outline, entry));
        else missed.push(entry.assetId!);
      }
      if (missed.length) setFailed((before) => new Set([...before, ...missed]));
    })();
    return () => {
      live = false;
    };
  }, [filesKey, isActive, pdfCache, walkthroughId]);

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
    const current = getBookmarks(walkthroughId).rows;
    if (!nameIsFree(current, name, type)) return;
    const parentId = bookmark.parentId ?? null;
    const siblings = current.filter((row) => row.parentId === parentId);
    change((current) => [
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
    const current = getBookmarks(walkthroughId).rows;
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
    change((rows) => rows.map((row) => (row.id === id ? next : row)));
  };

  const remove = (id: string) => {
    const { removed } = removeBookmarkWithDescendants(getBookmarks(walkthroughId).rows, id);
    if (!removed.length) return;
    change((rows) => removeBookmarkWithDescendants(rows, id).next);
    showToast(bookmarkDeleteMessage(removed), "info", {
      action: {
        label: "Undo",
        id: `bookmark:${id}`,
        onClick: () => change((rows) => restoreRemovedBookmarks(rows, removed)),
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
  const waiting = (!ready || filesKey !== "") && rows.length === 0;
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
          isActive={isActive}
          draftKey={walkthroughId}
          headActionsHost={phone ? null : headActionsHost}
        />
      </div>
    </div>
  );
}
