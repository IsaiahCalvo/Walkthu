"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { isNewWalk } from "@/lib/desktop/new-walk-list";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { announceLocalRowAdded } from "@/lib/local-rows";
import { retryWhileOnline } from "@/lib/retry-while-online";
import { listenToRowNotes } from "@/lib/row-notes";
import { serverReached } from "@/lib/server-watch";
import { workStorage } from "@/lib/work-storage";
import { createClient } from "@/utils/supabase/client";
import { parseStoredBookmarks, storageKeyForWalkthrough, type RailBookmark } from "../floor-rail-model";
import { joinBookmarks, sameBookmark, twinsOf, type KeptBookmark } from "./bookmark-rows";

// A walk's bookmarks, the same for everyone who opens it, on every device, as
// Survey's are. One row per bookmark: two people who add, rename or move
// different ones never undo each other, and of two changes to the same one the
// later stays. A change is on this device before anything else happens and
// leaves it only when the server has it.
//
// A file with no account, and a person who may only look, keep theirs on the
// device alone, as every walk did before.

const TABLE = "walkthrough_bookmarks";
const SAVE_DELAY_MS = 400;
const SEND_ROWS = 500;
const PAGE_ROWS = 1000;
/** Rows are asked for from a little before the newest one seen: a slow save can land behind a quick one. */
const LOOK_BACK_MS = 60_000;
/** PostgREST's and Postgres's words for a table this database doesn't have yet. */
const TABLE_MISSING = /^(PGRST205|42P01)$/;
/** A refusal from the database (no access, a locked walk, bad input), not a lost connection. */
const REFUSED = /^(42|22|23|P0)/;
/** Set once the database has answered, so a change made with no connection counts as waiting. */
const TABLE_SEEN_KEY = "walkthru:bookmarks-ready";

const savedKey = (walkthroughId: string) => `walkthru:bookmarks:${walkthroughId}`;
/** Says that a person's own change waits in the kept rows. */
const waitingKey = (walkthroughId: string) => `walkthru:bookmarks-waiting:${walkthroughId}`;
const filesKey = (walkthroughId: string) => `${storageKeyForWalkthrough(walkthroughId)}:files-read`;

type Saved = {
  rows: Map<string, RailBookmark>;
  /** Files whose own bookmarks someone has taken in. */
  files: Set<string>;
  /** Deleted for everyone: a file's own bookmark must not come back. */
  gone: Set<string>;
  since: string | null;
};

export type BookmarksSnapshot = {
  rows: RailBookmark[];
  /** False until it is known which files' own bookmarks the walk has. */
  ready: boolean;
};

type Entry = {
  saved: Saved;
  kept: KeptBookmark[];
  /** The kept rows and files as this page last read or wrote them. */
  keptText: string | null;
  snapshot: BookmarksSnapshot;
  /** The server was asked once, or need not be. */
  asked: boolean;
  mayWrite: boolean;
  open: number;
  stop: (() => void) | null;
  timer: ReturnType<typeof setTimeout> | null;
  sending: Promise<void> | null;
  /** Goes up with each save, so a read that began before it is read again. */
  saves: number;
  reading: Promise<boolean> | null;
  readAgain: boolean;
  refused: boolean;
};

const EMPTY: BookmarksSnapshot = { rows: [], ready: false };
const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();

type Client = ReturnType<typeof createClient>;
let client: Client | null = null;
const getClient = () => (client ??= createClient());

const emptySaved = (): Saved => ({ rows: new Map(), files: new Set(), gone: new Set(), since: null });

function readSaved(walkthroughId: string): Saved {
  try {
    const kept = JSON.parse(window.localStorage.getItem(savedKey(walkthroughId)) ?? "null") as {
      rows?: unknown; files?: unknown; gone?: unknown; since?: unknown;
    } | null;
    if (!kept || typeof kept.since !== "string") return emptySaved();
    const strings = (list: unknown) => (Array.isArray(list) ? list.map(String) : []);
    return {
      rows: new Map(parseStoredBookmarks(JSON.stringify(kept.rows)).map((row) => [row.id, row])),
      files: new Set(strings(kept.files)),
      gone: new Set(strings(kept.gone)),
      since: kept.since,
    };
  } catch {
    return emptySaved();
  }
}

function writeSaved(walkthroughId: string, saved: Saved) {
  const text = JSON.stringify({ rows: [...saved.rows.values()], files: [...saved.files], gone: [...saved.gone], since: saved.since });
  try {
    window.localStorage.setItem(savedKey(walkthroughId), text);
  } catch {
    // Private windows and full storage. An old copy must not stay behind.
    try {
      window.localStorage.removeItem(savedKey(walkthroughId));
    } catch {
      /* nothing is kept */
    }
  }
}

function readKeptFiles(walkthroughId: string): string[] {
  try {
    const list: unknown = JSON.parse(workStorage.getItem(filesKey(walkthroughId)) ?? "[]");
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
}

function tableSeen(): boolean {
  try {
    return window.localStorage.getItem(TABLE_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function setTableSeen(seen: boolean) {
  try {
    if (seen) window.localStorage.setItem(TABLE_SEEN_KEY, "1");
    else window.localStorage.removeItem(TABLE_SEEN_KEY);
  } catch {
    /* asked again next time */
  }
}

function entryFor(walkthroughId: string): Entry {
  let entry = entries.get(walkthroughId);
  if (!entry) {
    const keptText = typeof window === "undefined" ? null : workStorage.getItem(storageKeyForWalkthrough(walkthroughId));
    const saved = typeof window === "undefined" || isDeviceWalkthrough(walkthroughId) ? emptySaved() : readSaved(walkthroughId);
    const kept = parseStoredBookmarks(keptText);
    entry = {
      saved,
      kept,
      keptText,
      snapshot: { rows: joinBookmarks(saved.rows, kept), ready: saved.since !== null || isDeviceWalkthrough(walkthroughId) },
      asked: saved.since !== null || isDeviceWalkthrough(walkthroughId),
      mayWrite: false,
      open: 0,
      stop: null,
      timer: null,
      sending: null,
      saves: 0,
      reading: null,
      readAgain: false,
      refused: false,
    };
    entries.set(walkthroughId, entry);
  }
  return entry;
}

function emit(walkthroughId: string) {
  const entry = entryFor(walkthroughId);
  entry.snapshot = { rows: joinBookmarks(entry.saved.rows, entry.kept), ready: entry.asked };
  for (const listener of listeners.get(walkthroughId) ?? []) listener();
}

/** Takes over what another tab of this browser kept. Without it, this tab's next change wrote over it (KAL-1048). */
function takeOtherTab(walkthroughId: string): boolean {
  const entry = entryFor(walkthroughId);
  const text = workStorage.getItem(storageKeyForWalkthrough(walkthroughId));
  if (text === entry.keptText) return false;
  entry.keptText = text;
  entry.kept = parseStoredBookmarks(text);
  return true;
}

function keep(walkthroughId: string, kept: KeptBookmark[]) {
  const entry = entryFor(walkthroughId);
  entry.kept = kept;
  const key = storageKeyForWalkthrough(walkthroughId);
  // An empty list is written too: a deleted bookmark is not one never made.
  entry.keptText = kept.length || entry.saved.since === null ? JSON.stringify(kept) : null;
  if (entry.keptText === null) workStorage.removeItem(key);
  else workStorage.setItem(key, entry.keptText);
}

/** Whether this walk's bookmarks go to the server from here. */
const sends = (walkthroughId: string) => entryFor(walkthroughId).mayWrite && !isDeviceWalkthrough(walkthroughId);

type ServerRow = {
  bookmark_id: string; kind: string; name: string; parent_id: string | null; place: number;
  floor_id: string | null; page_index: number | null; page_number: number | null; deleted: boolean; updated_at: string;
};

const fromServer = (row: ServerRow): RailBookmark => ({
  id: row.bookmark_id,
  name: row.name,
  type: row.kind === "folder" ? "folder" : "bookmark",
  sheetNumber: row.page_number ?? undefined,
  sheetKey: row.floor_id && row.page_index !== null ? `${row.floor_id}:${row.page_index}` : undefined,
  floorId: row.floor_id ?? undefined,
  pageIndex: row.page_index ?? undefined,
  parentId: row.parent_id,
  order: row.place,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toServer(walkthroughId: string, row: KeptBookmark) {
  const onPage = row.type === "bookmark" && row.floorId && UUID.test(row.floorId) && Number.isInteger(row.pageIndex);
  return {
    walkthrough_id: walkthroughId,
    bookmark_id: row.id,
    kind: row.type,
    name: row.name.slice(0, 500) || "Untitled",
    parent_id: row.parentId,
    place: Math.round(row.order),
    floor_id: onPage ? row.floorId! : null,
    page_index: onPage ? row.pageIndex! : null,
    page_number: row.type === "bookmark" ? (row.sheetNumber ?? null) : null,
    deleted: row.gone === true,
  };
}

const fileMark = (walkthroughId: string, assetId: string) => ({
  walkthrough_id: walkthroughId, bookmark_id: `file:${assetId}`, kind: "file", name: assetId, parent_id: null,
  place: 0, floor_id: null, page_index: null, page_number: null, deleted: false,
});

/** The rows that changed since this device last looked. Throws what the database said. */
async function fetchRows(walkthroughId: string, since: string | null): Promise<ServerRow[]> {
  const rows: ServerRow[] = [];
  for (let from = 0; ; from += PAGE_ROWS) {
    let ask = getClient()
      .from(TABLE)
      .select("bookmark_id,kind,name,parent_id,place,floor_id,page_index,page_number,deleted,updated_at")
      .eq("walkthrough_id", walkthroughId);
    if (since) ask = ask.gte("updated_at", new Date(Date.parse(since) - LOOK_BACK_MS).toISOString());
    const { data, error } = await ask.order("bookmark_id", { ascending: true }).range(from, from + PAGE_ROWS - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as ServerRow[]));
    if ((data ?? []).length < PAGE_ROWS) return rows;
  }
}

function takeServerRows(walkthroughId: string, list: readonly ServerRow[]) {
  const entry = entryFor(walkthroughId);
  const { rows, files, gone } = entry.saved;
  let since = entry.saved.since ?? "";
  for (const row of list) {
    if (Date.parse(row.updated_at) > (Date.parse(since) || 0)) since = row.updated_at;
    if (row.kind === "file") files.add(row.name);
    else if (row.deleted) {
      rows.delete(row.bookmark_id);
      gone.add(row.bookmark_id);
    } else {
      gone.delete(row.bookmark_id);
      rows.set(row.bookmark_id, fromServer(row));
    }
  }
  // "" is a walk the server answered for that has no bookmarks yet.
  entry.saved.since = since;
  writeSaved(walkthroughId, entry.saved);
}

/** Reads what changed. True when the server has answered. */
function read(walkthroughId: string): Promise<boolean> {
  const entry = entryFor(walkthroughId);
  if (entry.reading) {
    entry.readAgain = true;
    return entry.reading;
  }
  entry.reading = (async () => {
    let answered = false;
    do {
      entry.readAgain = false;
      const saves = entry.saves;
      try {
        if (isDeviceWalkthrough(walkthroughId) || isNewWalk(walkthroughId) || !serverReached()) break;
        const list = await fetchRows(walkthroughId, entry.saved.since || null);
        // A save landed meanwhile: these may be older than what it wrote.
        if (entry.saves !== saves) {
          entry.readAgain = true;
          continue;
        }
        takeServerRows(walkthroughId, list);
        setTableSeen(true);
        answered = true;
      } catch (error) {
        // Offline, or no access: what this device has stays on screen.
        if (TABLE_MISSING.test(String((error as { code?: string })?.code ?? ""))) setTableSeen(false);
        answered = false;
      }
    } while (entry.readAgain);
    takeOtherTab(walkthroughId);
    entry.asked = true;
    emit(walkthroughId);
    return answered;
  })().finally(() => {
    entry.reading = null;
  });
  return entry.reading;
}

/** Puts rows on the server. False when they stay here. */
async function put(entry: Entry, rows: readonly ReturnType<typeof toServer>[], onlyNew: boolean): Promise<boolean> {
  for (let from = 0; from < rows.length; from += SEND_ROWS) {
    const { error } = await getClient()
      .from(TABLE)
      .upsert(rows.slice(from, from + SEND_ROWS) as never, { onConflict: "walkthrough_id,bookmark_id", ignoreDuplicates: onlyNew });
    if (error) {
      const code = String(error.code ?? "");
      entry.refused = REFUSED.test(code) && !TABLE_MISSING.test(code);
      return false;
    }
  }
  return true;
}

/**
 * Sends what this device keeps. What the server has already, from this file or
 * from another device that took it in, is let go and nothing comes up twice.
 */
export function sendBookmarks(walkthroughId: string): Promise<void> {
  const entry = entryFor(walkthroughId);
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  if (entry.refused || !sends(walkthroughId)) return Promise.resolve();
  entry.sending ??= (async () => {
    try {
      for (;;) {
        takeOtherTab(walkthroughId);
        const files = readKeptFiles(walkthroughId);
        if (!entry.kept.length && !files.length) break;
        if (!(await read(walkthroughId))) return;
        const { saved } = entry;
        const sent = entry.kept;
        const twins = twinsOf(sent, saved.rows);
        const under = (row: KeptBookmark): KeptBookmark => ({ ...row, parentId: row.parentId && (twins.get(row.parentId) ?? row.parentId) });
        const fresh = sent.filter((row) => !row.edit && !row.gone && !twins.has(row.id) && !saved.rows.has(row.id) && !saved.gone.has(row.id)).map(under);
        const edits = sent.filter((row) => row.edit).map(under);
        const marks = files.filter((id) => !saved.files.has(id));
        // A file's mark goes last: cut short, its bookmarks are sent once more.
        const done =
          (await put(entry, fresh.map((row) => toServer(walkthroughId, row)), true)) &&
          (await put(entry, edits.map((row) => toServer(walkthroughId, row)), false)) &&
          (await put(entry, marks.map((id) => fileMark(walkthroughId, id)) as never, true));
        if (!done) return;
        entry.saves += 1;
        for (const row of [...fresh, ...edits]) {
          if (row.gone) {
            saved.rows.delete(row.id);
            saved.gone.add(row.id);
          } else {
            const shown: KeptBookmark = { ...row };
            delete shown.edit;
            delete shown.own;
            saved.rows.set(row.id, shown);
            saved.gone.delete(row.id);
          }
        }
        for (const id of marks) saved.files.add(id);
        writeSaved(walkthroughId, saved);
        // Changed again while it was on its way: that change still waits.
        takeOtherTab(walkthroughId);
        const before = new Map(sent.map((row) => [row.id, row]));
        const left = entry.kept.filter((row) => {
          const was = before.get(row.id);
          return !was || !sameBookmark(was, row) || Boolean(was.edit) !== Boolean(row.edit);
        });
        keep(walkthroughId, left);
        const filesLeft = readKeptFiles(walkthroughId).filter((id) => !saved.files.has(id));
        if (filesLeft.length) workStorage.setItem(filesKey(walkthroughId), JSON.stringify(filesLeft));
        else workStorage.removeItem(filesKey(walkthroughId));
        emit(walkthroughId);
        // Someone else's row may have stood in the way of one sent as new.
        if (fresh.length) await read(walkthroughId);
      }
      workStorage.removeItem(waitingKey(walkthroughId));
    } catch {
      // Lost connection: sent again when it comes back.
    }
  })().finally(() => {
    entry.sending = null;
  });
  return entry.sending;
}

function sendSoon(walkthroughId: string) {
  const entry = entryFor(walkthroughId);
  if (!sends(walkthroughId)) return;
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => void sendBookmarks(walkthroughId), SAVE_DELAY_MS);
}

/** The person made, changed, moved or deleted bookmarks: `change` gets the list on screen and answers the new one. */
export function changeBookmarks(walkthroughId: string, change: (rows: RailBookmark[]) => RailBookmark[]) {
  const entry = entryFor(walkthroughId);
  // Another tab may have written a moment ago: change that list, not an older one.
  const shown = takeOtherTab(walkthroughId) ? joinBookmarks(entry.saved.rows, entry.kept) : entry.snapshot.rows;
  const before = new Map(shown.map((row) => [row.id, row]));
  const next = change(shown);
  const kept = new Map(entry.kept.map((row) => [row.id, row]));
  const shared = sends(walkthroughId);
  const mark = (id: string) =>
    shared || kept.get(id)?.edit ? { edit: true as const } : entry.saved.rows.has(id) ? { own: true as const } : null;
  const left = new Set<string>();
  for (const row of next) {
    left.add(row.id);
    const was = before.get(row.id);
    if (was && sameBookmark(was, row)) continue;
    kept.set(row.id, { ...row, ...mark(row.id) });
  }
  for (const row of shown) {
    if (left.has(row.id)) continue;
    const how = mark(row.id);
    if (how) kept.set(row.id, { ...row, ...how, gone: true });
    else kept.delete(row.id);
  }
  keep(walkthroughId, [...kept.values()]);
  if (shared && tableSeen()) {
    workStorage.setItem(waitingKey(walkthroughId), "1");
    announceLocalRowAdded();
  }
  emit(walkthroughId);
  sendSoon(walkthroughId);
}

/** Files whose own bookmarks are in the list already, or were and were deleted. */
export function bookmarkFilesRead(walkthroughId: string): ReadonlySet<string> {
  return new Set([...entryFor(walkthroughId).saved.files, ...readKeptFiles(walkthroughId)]);
}

/** A file's own bookmarks join the list, once. */
export function addFileBookmarks(walkthroughId: string, assetId: string, rows: readonly RailBookmark[]) {
  if (bookmarkFilesRead(walkthroughId).has(assetId)) return;
  takeOtherTab(walkthroughId);
  if (rows.length) keep(walkthroughId, [...entryFor(walkthroughId).kept, ...rows]);
  workStorage.setItem(filesKey(walkthroughId), JSON.stringify([...readKeptFiles(walkthroughId), assetId]));
  emit(walkthroughId);
  sendSoon(walkthroughId);
}

/**
 * A file with no account moved into one (move-to-account.ts): its bookmarks go
 * with it, onto the account's drawing. This browser keeps them until the
 * server has them.
 */
export async function handOverBookmarks(from: string, to: { walkthroughId: string; floorId: string; assetId: string }) {
  const rows = parseStoredBookmarks(workStorage.getItem(storageKeyForWalkthrough(from)));
  const files = readKeptFiles(from);
  if (rows.length || files.length) {
    const entry = entryFor(to.walkthroughId);
    entry.mayWrite = true;
    keep(to.walkthroughId, rows.map((row) => (row.pageIndex === undefined ? row : {
      ...row, floorId: to.floorId, sheetKey: `${to.floorId}:${row.pageIndex}`,
    })));
    if (files.length) workStorage.setItem(filesKey(to.walkthroughId), JSON.stringify([to.assetId]));
    if (rows.length && tableSeen()) workStorage.setItem(waitingKey(to.walkthroughId), "1");
    emit(to.walkthroughId);
    await sendBookmarks(to.walkthroughId);
  }
  workStorage.removeItem(storageKeyForWalkthrough(from));
  workStorage.removeItem(filesKey(from));
}

/** True while a person's own change waits for the server (the sync status). */
export function bookmarksWaiting(walkthroughId: string): boolean {
  return workStorage.getItem(waitingKey(walkthroughId)) !== null;
}

/** Sends a walk's waiting change while the walk isn't open. */
export async function sendWaitingBookmarks(walkthroughId: string): Promise<void> {
  if (!bookmarksWaiting(walkthroughId)) return;
  const entry = entryFor(walkthroughId);
  if (entry.open === 0) entry.mayWrite = true;
  await sendBookmarks(walkthroughId);
}

/** Reads a walk's bookmarks and keeps them in step while it is open. Returns a stop. */
export function openBookmarks(walkthroughId: string, mayWrite: boolean): () => void {
  const entry = entryFor(walkthroughId);
  entry.open += 1;
  entry.mayWrite = mayWrite;
  if (entry.open === 1 && !isDeviceWalkthrough(walkthroughId)) {
    entry.refused = false;
    void read(walkthroughId).then(() => sendBookmarks(walkthroughId));
    const again = () => void read(walkthroughId);
    try {
      const supabase = getClient();
      entry.stop =
        typeof supabase.channel === "function"
          ? listenToRowNotes(supabase, { scope: "walkthrough", id: walkthroughId, table: TABLE, onNote: again, onRejoined: again })
          : null;
    } catch {
      // No live notes: the bookmarks still read and save.
    }
  }
  return () => {
    entry.open -= 1;
    if (entry.open > 0) return;
    entry.stop?.();
    entry.stop = null;
    void sendBookmarks(walkthroughId);
  };
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    for (const [walkthroughId, entry] of entries) {
      if (entry.open > 0) void read(walkthroughId).then(() => sendBookmarks(walkthroughId));
    }
  });
  window.addEventListener("storage", (event) => {
    for (const walkthroughId of entries.keys()) {
      if (event.key === storageKeyForWalkthrough(walkthroughId) && takeOtherTab(walkthroughId)) emit(walkthroughId);
      // The other tab has what the server said; this one may have no live notes.
      else if (event.key === savedKey(walkthroughId) && event.newValue) {
        entryFor(walkthroughId).saved = readSaved(walkthroughId);
        emit(walkthroughId);
      }
    }
  });
  // A save that failed while the browser stayed online (#1002).
  retryWhileOnline(() => {
    for (const [walkthroughId, entry] of entries) {
      if (entry.open > 0 && !entry.timer && (entry.kept.length || bookmarksWaiting(walkthroughId))) void sendBookmarks(walkthroughId);
    }
  });
}

function subscribe(walkthroughId: string, listener: () => void) {
  let set = listeners.get(walkthroughId);
  if (!set) listeners.set(walkthroughId, (set = new Set()));
  set.add(listener);
  return () => void set.delete(listener);
}

export const getBookmarks = (walkthroughId: string): BookmarksSnapshot => entryFor(walkthroughId).snapshot;

/**
 * The walk's bookmarks. The server is asked while the panel is on screen, and
 * also behind it when this device has some to send. `shared` is false for a
 * guest link, which has no account to read them with.
 */
export function useBookmarks(
  walkthroughId: string,
  { shown, shared, mayWrite }: { shown: boolean; shared: boolean; mayWrite: boolean },
): BookmarksSnapshot {
  // What is kept may have changed while no panel of this walk was on screen.
  useState(() => {
    const entry = entryFor(walkthroughId);
    if (typeof window !== "undefined" && takeOtherTab(walkthroughId)) {
      entry.snapshot = { rows: joinBookmarks(entry.saved.rows, entry.kept), ready: entry.asked };
    }
  });
  const open = shared && (shown || (mayWrite && typeof window !== "undefined" && entryFor(walkthroughId).kept.length > 0));
  useEffect(() => (open ? openBookmarks(walkthroughId, mayWrite) : undefined), [mayWrite, open, walkthroughId]);
  const snapshot = useSyncExternalStore(
    (listener) => subscribe(walkthroughId, listener),
    () => getBookmarks(walkthroughId),
    () => EMPTY,
  );
  return shared || snapshot.ready ? snapshot : { rows: snapshot.rows, ready: true };
}

export function resetBookmarksForTests() {
  for (const entry of entries.values()) {
    if (entry.timer) clearTimeout(entry.timer);
    entry.stop?.();
  }
  entries.clear();
  listeners.clear();
  client = null;
}
