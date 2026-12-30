"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { AccountNeededNote } from "./account-needed-note";
import type { NodeRecord } from "@/lib/walkthroughs";
import Icon from "@/vendor/survey-viewer/src/Icons.jsx";
import { ensureHistoryPanelStyle } from "@/vendor/survey-viewer/src/components/revisions/historyPanelStyle.js";
import {
  buildHistoryFeed,
  HISTORY_FILTERS,
  HISTORY_STATUS_LEGEND,
  historyClockLabel,
  historyRangeLabel,
  historyShortVerb,
} from "@/vendor/survey-viewer/src/utils/historyFeed.js";
import type { SheetEntry } from "./floor-rail-model";
import { ClearSearch } from "../clear-search";
import { buttonClass } from "../dialog-look";
import { bringBack, canBringBack } from "./history/restore-from-history";
import { useWalkHistory } from "./history/use-walk-history";
import { historyPageNumbers, newestLifeLines, nodeIdOf, toFeedRow, type FeedRow, type WalkHistoryRow } from "./history/walk-history";
import { buildMarkupRows, type MarkupRow } from "./markups/markups-model";
import { useMarkupsSnapshot } from "./markups/markups-store";
import { useSidePanelActionsHost } from "./side-panel-head";

// Survey's History (RevisionsPanel.jsx) for a walk: its look, words, folding
// and filters are Survey's own files; the lines come from the walk's
// drawing_history_events, which the database writes with every save (KAL-999).

type Entry = {
  key: string;
  row: FeedRow;
  ms: number;
  kind: string;
  verb: string;
  noun: string;
  suffix: string;
  glyph: string;
  page: number | null;
  status: string;
  actorShort: string;
};
type Group = { key: string; entries: Entry[]; first: Entry; last: Entry; count: number };
type FeedItem = { type: "day"; key: string; label: string } | { type: "group"; group: Group };

export function HistoryPanel({
  walkthroughId,
  entries,
  nodes,
  deviceFile,
  phone = false,
  userId,
  isActive,
  onJump,
  onOpenMark,
  onOpenNode,
}: {
  walkthroughId: string;
  entries: SheetEntry[];
  nodes: readonly NodeRecord[];
  deviceFile: boolean;
  /** The phone's own History sheet: Survey's touch sizes, and its title. */
  phone?: boolean;
  userId: string | null;
  isActive: boolean;
  onJump: (floorId: string, pageIndex: number) => void;
  onOpenMark: (row: MarkupRow) => void;
  onOpenNode?: (node: NodeRecord) => void;
}) {
  const { rows, failed, older, now, refresh, loadOlder } = useWalkHistory(walkthroughId, isActive && !deviceFile);
  const [filter, setFilter] = useState("all");
  const [statuses, setStatuses] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [openFolds, setOpenFolds] = useState<ReadonlySet<string>>(new Set());
  const [keyboardNav, setKeyboardNav] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const headHost = useSidePanelActionsHost();
  const { annotationsByPage } = useMarkupsSnapshot(walkthroughId);
  useEffect(ensureHistoryPanelStyle, []);

  const pageNumbers = useMemo(() => historyPageNumbers(entries), [entries]);
  const feedRows = useMemo(() => (rows ?? []).map((row) => toFeedRow(row, pageNumbers)), [rows, pageNumbers]);
  const feed = useMemo(
    () =>
      buildHistoryFeed(feedRows, { currentUserId: userId, filter, statuses, query, now }) as {
        items: FeedItem[];
        groupCount: number;
      },
    [feedRows, userId, filter, statuses, query, now],
  );
  const life = useMemo(() => newestLifeLines(rows ?? []), [rows]);

  // The lines on screen, in order: Up and Down step through them.
  const lines = useMemo(() => {
    const list: Array<{ key: string; entry: Entry }> = [];
    for (const item of feed.items) {
      if (item.type !== "group") continue;
      list.push({ key: item.group.key, entry: item.group.last });
      if (item.group.count > 1 && openFolds.has(item.group.key)) {
        for (const entry of [...item.group.entries].reverse()) list.push({ key: `e:${entry.key}`, entry });
      }
    }
    return list;
  }, [feed, openFolds]);

  /** The row's mark or Node, picked where it is. False when it isn't on the page. */
  const showThing = (row: WalkHistoryRow) => {
    if (!row.floor_id || row.page_index === null) return false;
    const nodeId = nodeIdOf(row);
    const node = nodeId ? nodes.find((one) => one.id === nodeId) : undefined;
    if (node && onOpenNode && life.get(node.id)?.action_type !== "delete") {
      onOpenNode(node);
      return true;
    }
    const pageKey = `${row.floor_id}:${row.page_index}`;
    const mark = annotationsByPage[pageKey]?.find((one) => row.mark_ids?.includes(one.id));
    const found = mark
      ? buildMarkupRows({ [pageKey]: [mark] }, { sheetNumbers: pageNumbers })[0]
      : undefined;
    if (found) onOpenMark(found);
    return Boolean(found);
  };
  const show = (row: WalkHistoryRow) => {
    if (!row.floor_id || row.page_index === null) return;
    if (!showThing(row)) onJump(row.floor_id, row.page_index);
  };
  // What Restore just put back is shown as soon as the page has it (Survey).
  const [broughtBack, setBroughtBack] = useState<WalkHistoryRow | null>(null);
  useEffect(() => {
    if (broughtBack && showThing(broughtBack)) setBroughtBack(null);
    // `showThing` reads only what is listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [broughtBack, annotationsByPage, nodes, life]);
  const select = (key: string, entry: Entry) => {
    setBroughtBack(null);
    setSelectedKey(key);
    setTrouble(null);
    show(entry.row.walk);
  };
  const clearPick = () => setSelectedKey(null);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && selectedKey) {
      event.stopPropagation();
      clearPick();
      return;
    }
    if (event.target !== event.currentTarget) return;
    const at = lines.findIndex((line) => line.key === selectedKey);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      const next = lines[event.key === "ArrowDown" ? Math.min(at + 1, lines.length - 1) : Math.max(at - 1, 0)];
      if (!next) return;
      setKeyboardNav(true);
      select(next.key, next.entry);
      document.getElementById(`dh-line-${next.key}`)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && at >= 0) {
      event.preventDefault();
      show(lines[at]!.entry.row.walk);
    }
  };

  const restore = async (row: WalkHistoryRow) => {
    setBusy(true);
    setTrouble(null);
    const problem = await bringBack(walkthroughId, row);
    setTrouble(problem);
    await refresh();
    setBusy(false);
    if (problem) return;
    // Back to the whole list, with the restored thing picked where it is.
    setFilter((now) => (now === "deleted" ? "all" : now));
    setSelectedKey(null);
    setBroughtBack(row);
  };

  // What the picked line says under itself: Restore on something that is
  // still gone, and plain words where it came back or went later.
  const underLine = (row: WalkHistoryRow) => {
    const ids = row.mark_ids ?? [];
    const gone = ids.filter((id) => life.get(id)?.action_type === "delete");
    if (row.action_type === "delete") {
      if (gone.length === 0) return <span className="dh-note">Back on the page now</span>;
      if (!gone.some((id) => life.get(id) === row) || !canBringBack(row)) return null;
      return restoreButton(row);
    }
    const later = ids.length === 1 && gone.length === 1 ? life.get(ids[0]!)! : null;
    if (!later) return null;
    return (
      <>
        <span className="dh-note">This was deleted later.</span>
        {canBringBack(later) ? restoreButton(later) : null}
      </>
    );
  };
  const restoreButton = (row: WalkHistoryRow) => (
    <button
      type="button"
      className="dh-restore"
      disabled={busy}
      aria-label="Restore: put it back where it was"
      onClick={(event) => {
        event.stopPropagation();
        void restore(row);
      }}
    >
      <span><Icon name="rotateCcw" size={15} /></span>
      Restore
    </button>
  );

  const line = (key: string, entry: Entry, group: Group | null) => {
    const selected = selectedKey === key;
    const row = entry.row.walk;
    const under = selected ? underLine(row) : null;
    const folded = group !== null && group.count > 1;
    const open = folded && openFolds.has(key);
    return (
      <div
        key={key}
        id={`dh-line-${key}`}
        className={`dh-row${group ? "" : " child"}${selected ? " sel" : ""}${row.action_type === "delete" ? " del" : ""}${selected && keyboardNav ? " focus" : ""}`}
        data-status={entry.status}
        data-testid="history-line"
        role="option"
        aria-selected={selected}
        onClick={() => {
          setKeyboardNav(false);
          select(key, entry);
        }}
      >
        {group ? <i className="dh-st" aria-hidden="true" /> : <span aria-hidden="true" />}
        <span className="dh-g" aria-hidden="true"><Icon name={entry.glyph} size={group ? 18 : 15} /></span>
        <div>
          <div className="dh-s">
            {group ? (
              <>
                <b>{entry.actorShort}</b> <span className="dh-v">{entry.verb}</span>
                {entry.noun ? ` ${entry.noun}` : ""}
                {entry.suffix ? ` ${entry.suffix}` : ""}
              </>
            ) : (
              historyShortVerb(entry.kind)
            )}
            {folded ? (
              <button
                type="button"
                className={`dh-fold${open ? " open" : ""}`}
                aria-expanded={open}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpenFolds((current) => {
                    const next = new Set(current);
                    if (!next.delete(key)) next.add(key);
                    return next;
                  });
                }}
              >
                <span>· {group.count} edits</span>
                <span><Icon name="chevronDown" size={12} /></span>
              </button>
            ) : null}
          </div>
          <div className="dh-m">
            {folded ? historyRangeLabel(group.first.ms, entry.ms, now) : historyClockLabel(entry.ms, now)}
            {group && entry.page ? ` · p. ${entry.page}` : ""}
          </div>
          {selected && entry.kind === "locked" ? (
            <div className="dh-note dh-detail">No one can change or delete it until it’s unlocked.</div>
          ) : null}
          {under ? <div className="dh-act">{under}</div> : null}
          {selected && trouble ? <div className="dh-note dh-detail" role="alert">{trouble}</div> : null}
        </div>
      </div>
    );
  };

  if (deviceFile) {
    return (
      <div className={`dh-panel${phone ? " dh-panel--phone" : ""}`} data-testid="history-panel">
        <AccountNeededNote name="history">
          History starts once this file is in an account. Until then, Undo and Redo step through your changes.
        </AccountNeededNote>
      </div>
    );
  }

  const head = (
    <div className="dh-headrow">
      {searchOpen ? (
        <input
          ref={searchRef}
          autoFocus
          className="dh-search"
          type="search"
          aria-label="Search history"
          placeholder="Search history"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setQuery("");
              setSearchOpen(false);
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              listRef.current?.focus();
              if (lines[0]) select(lines[0].key, lines[0].entry);
            }
          }}
        />
      ) : (
        <span className="dh-count">
          {headHost ? null : <span className="dh-title">History</span>}
          <span>{rows === null ? "" : feed.groupCount === 1 ? "1 entry" : `${feed.groupCount} entries`}</span>
        </span>
      )}
      <button
        type="button"
        className="dh-ib"
        data-glyph-only=""
        aria-label={searchOpen ? "Close search" : "Search history"}
        aria-pressed={searchOpen}
        onClick={() => {
          if (searchOpen) setQuery("");
          setSearchOpen(!searchOpen);
        }}
      >
        <span><Icon name={searchOpen && !headHost ? "close" : "search"} size={phone ? 20 : 16} /></span>
      </button>
    </div>
  );

  const emptyText = query.trim()
    ? "Nothing matches that search."
    : statuses.length > 0
      ? "Nothing matches this filter."
      : filter === "deleted"
        ? "Nothing has been deleted."
        : filter === "me"
          ? "You haven’t changed anything here yet."
          : "No changes yet.";

  return (
    <div className={`dh-panel${phone ? " dh-panel--phone" : ""}`} data-testid="history-panel">
      {headHost ? createPortal(head, headHost) : null}
      <div className="dh-head">
        {headHost ? null : head}
        <div className="dh-chips" role="group" aria-label="Show">
          {HISTORY_FILTERS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={filter === option.id}
              className={`dh-chip${filter === option.id ? " on" : ""}`}
              onClick={() => {
                setFilter(option.id);
                clearPick();
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="dh-legend">
          {HISTORY_STATUS_LEGEND.map((item) => (
            <button
              key={item.id}
              type="button"
              data-status={item.id}
              aria-pressed={statuses.includes(item.id)}
              onClick={() => {
                setStatuses((current) =>
                  current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id],
                );
                clearPick();
              }}
            >
              <i aria-hidden="true" />
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div
        ref={listRef}
        className="dh-body"
        role="listbox"
        aria-label="History"
        aria-activedescendant={selectedKey ? `dh-line-${selectedKey}` : undefined}
        tabIndex={0}
        onScroll={(event) => {
          const list = event.currentTarget;
          if (older === "more" && list.scrollHeight - list.scrollTop - list.clientHeight < 180) void loadOlder();
        }}
        onKeyDown={onKeyDown}
      >
        {rows === null ? (
          <div className="dh-empty">
            {failed ? "Couldn’t reach the server. History will try again in a few seconds." : "Loading…"}
          </div>
        ) : feed.items.length === 0 ? (
          <div className="dh-empty">
            {emptyText}
            <ClearSearch query={query} onClear={() => setQuery("")} center />
            {statuses.length > 0 && !query.trim() ? (
              <div className="mt-2">
                <button type="button" className={buttonClass("ghost", "xs")} onClick={() => setStatuses([])}>
                  Clear filter
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
        {feed.items.map((item) => {
          if (item.type === "day") return <div key={`day:${item.label}`} className="dh-day">{item.label}</div>;
          const { group } = item;
          const open = group.count > 1 && openFolds.has(group.key);
          // One keyed piece per group: a plain list here goes by its place, so a
          // new line on top made every line anew and moved the reader's place.
          return (
            <Fragment key={group.key}>
              {line(group.key, group.last, group)}
              {open ? [...group.entries].reverse().map((entry) => line(`e:${entry.key}`, entry, null)) : null}
            </Fragment>
          );
        })}
        {older === "none" || rows === null ? null : (
          <button type="button" className="dh-more" disabled={older === "loading"} onClick={() => void loadOlder()}>
            {older === "loading" ? "Loading…" : "Load older"}
          </button>
        )}
      </div>
    </div>
  );
}
