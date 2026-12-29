"use client";

import { useEffect, useSyncExternalStore } from "react";
import { isNewWalk } from "@/lib/desktop/new-walk-list";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { readDeviceWalkthrough, updateDeviceWalkthrough } from "@/lib/device-walkthrough/store";
import { announceLocalRowAdded, createLocalRows } from "@/lib/local-rows";
import { retryWhileOnline } from "@/lib/retry-while-online";
import { serverReached } from "@/lib/server-watch";
import { listenToRowNotes } from "@/lib/row-notes";
import { createClient } from "@/utils/supabase/client";
import { isFormValueRow, mergeFormValues, formValueKey, type FormValueRow } from "@/lib/form-values";

// What people typed into a PDF's own form fields, per walk and file. A
// keystroke is on this device before anything else happens, and leaves it only
// when the server has it, so closing the page or losing the connection never
// loses a word. Other people's values arrive live. Two people in one field:
// the later one wins, as in Survey.

const TABLE = "pdf_form_values";
const SAVE_DELAY_MS = 400;
const SEND_ROWS = 200;
const PAGE_ROWS = 1000;
/** PostgREST's and Postgres's words for a table this database doesn't have yet. */
const TABLE_MISSING = /^(PGRST205|42P01)$/;
/** A refusal from the database (no access, bad input), not a lost connection. */
const REFUSED = /^(42|22|23|P0)/;
/** Set once the database has answered, so the fields also open with no connection. */
const TABLE_SEEN_KEY = "walkthru:form-values-ready";

export type FormValuesSnapshot = {
  /** False while the database can't keep values: the fields then only show, as pictures. */
  ready: boolean;
  byAsset: ReadonlyMap<string, FormValueRow[]>;
};

type Entry = {
  saved: Map<string, FormValueRow>;
  waiting: Map<string, FormValueRow>;
  snapshot: FormValuesSnapshot;
  ready: boolean;
  open: number;
  stop: (() => void) | null;
  timer: ReturnType<typeof setTimeout> | null;
  sending: Promise<void> | null;
  /** Goes up with each save, so a read that began before it is read again. */
  saves: number;
  reading: Promise<void> | null;
  readAgain: boolean;
  refused: boolean;
};

const EMPTY: FormValuesSnapshot = { ready: false, byAsset: new Map() };
const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
const waitingRows = createLocalRows<FormValueRow>({
  prefix: "walkthru:form-values-waiting:",
  idOf: formValueKey,
  isRow: isFormValueRow,
});
const cacheKey = (walkthroughId: string) => `walkthru:form-values:${walkthroughId}`;

type Client = ReturnType<typeof createClient>;
let client: Client | null = null;
const getClient = () => (client ??= createClient());

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Private windows and full storage: the value still shows and saves.
  }
}

function readCache(walkthroughId: string): FormValueRow[] {
  try {
    const list = JSON.parse(readStorage(cacheKey(walkthroughId)) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter(isFormValueRow) : [];
  } catch {
    return [];
  }
}

const keyed = (rows: readonly FormValueRow[]) => new Map(rows.map((row) => [formValueKey(row), row]));

function snapshotOf(entry: Pick<Entry, "saved" | "waiting" | "ready">): FormValuesSnapshot {
  const byAsset = new Map<string, FormValueRow[]>();
  for (const row of mergeFormValues([...entry.saved.values()], [...entry.waiting.values()])) {
    const list = byAsset.get(row.assetId);
    if (list) list.push(row);
    else byAsset.set(row.assetId, [row]);
  }
  return { ready: entry.ready, byAsset };
}

function entryFor(walkthroughId: string): Entry {
  let entry = entries.get(walkthroughId);
  if (!entry) {
    const device = isDeviceWalkthrough(walkthroughId);
    const start = {
      saved: keyed(device ? [] : readCache(walkthroughId)),
      waiting: keyed(waitingRows.list(walkthroughId)),
      // A file on this device shows its fields once its own values are read.
      ready: !device && readStorage(TABLE_SEEN_KEY) === "1",
    };
    entry = {
      ...start,
      snapshot: snapshotOf(start),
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
  entry.snapshot = snapshotOf(entry);
  for (const listener of listeners.get(walkthroughId) ?? []) listener();
}

function keepSaved(walkthroughId: string, saved: Map<string, FormValueRow>) {
  entryFor(walkthroughId).saved = saved;
  if (!isDeviceWalkthrough(walkthroughId)) {
    writeStorage(cacheKey(walkthroughId), saved.size ? JSON.stringify([...saved.values()]) : null);
  }
}

function setReady(entry: Entry, ready: boolean) {
  entry.ready = ready;
  writeStorage(TABLE_SEEN_KEY, ready ? "1" : null);
}

type ServerRow = { asset_id: string; field_id: string; field_name: string | null; field_type: string | null; value: unknown };

const fromServer = (row: ServerRow): FormValueRow => ({
  assetId: row.asset_id,
  fieldId: row.field_id,
  fieldName: row.field_name,
  fieldType: row.field_type,
  value: typeof row.value === "boolean" ? row.value : String(row.value ?? ""),
});

/** Every value the server has for a walk. Throws what the database said. */
async function fetchFormValues(walkthroughId: string): Promise<FormValueRow[]> {
  const rows: FormValueRow[] = [];
  for (let from = 0; ; from += PAGE_ROWS) {
    const { data, error } = await getClient()
      .from(TABLE)
      .select("asset_id,field_id,field_name,field_type,value")
      .eq("walkthrough_id", walkthroughId)
      .order("id", { ascending: true })
      .range(from, from + PAGE_ROWS - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as ServerRow[]).map(fromServer));
    if ((data ?? []).length < PAGE_ROWS) return rows;
  }
}

function read(walkthroughId: string): Promise<void> {
  const entry = entryFor(walkthroughId);
  if (entry.reading) {
    entry.readAgain = true;
    return entry.reading;
  }
  entry.reading = (async () => {
    do {
      entry.readAgain = false;
      const saves = entry.saves;
      try {
        if (isDeviceWalkthrough(walkthroughId)) {
          const file = await readDeviceWalkthrough(walkthroughId);
          if (file) keepSaved(walkthroughId, keyed(file.formValues ?? []));
          entry.ready = file !== null;
        } else if (!isNewWalk(walkthroughId) && serverReached()) {
          // Asked with no connection, it is tried for seven seconds first, and
          // an export waits for it.
          const rows = await fetchFormValues(walkthroughId);
          // A save landed meanwhile: these may be older than what it wrote.
          if (entry.saves !== saves) {
            entry.readAgain = true;
            continue;
          }
          keepSaved(walkthroughId, keyed(rows));
          setReady(entry, true);
        }
      } catch (error) {
        // Offline: what this device last saw stays on the page.
        if (TABLE_MISSING.test(String((error as { code?: string })?.code ?? ""))) setReady(entry, false);
      }
      emit(walkthroughId);
    } while (entry.readAgain);
  })().finally(() => {
    entry.reading = null;
  });
  return entry.reading;
}

/** Puts rows on the server or, for a file with no account, in this browser's file store. */
async function put(walkthroughId: string, rows: FormValueRow[]): Promise<"saved" | "refused" | "waits"> {
  if (isDeviceWalkthrough(walkthroughId)) {
    const kept = await updateDeviceWalkthrough(walkthroughId, (file) => ({
      file: { ...file, formValues: mergeFormValues(file.formValues ?? [], rows), updatedAt: new Date().toISOString() },
      result: true,
    }));
    return kept ? "saved" : "waits";
  }
  // The desktop app started this walk with no internet: it goes up first.
  if (isNewWalk(walkthroughId)) return "waits";
  const { error } = await getClient()
    .from(TABLE)
    .upsert(
      rows.map((row) => ({
        walkthrough_id: walkthroughId,
        asset_id: row.assetId,
        field_id: row.fieldId,
        field_name: row.fieldName,
        field_type: row.fieldType,
        value: row.value,
      })),
      { onConflict: "walkthrough_id,asset_id,field_id" },
    );
  if (!error) return "saved";
  const code = String(error.code ?? "");
  return REFUSED.test(code) && !TABLE_MISSING.test(code) ? "refused" : "waits";
}

/** Sends what waits. What can't go stays on this device, whatever the reason. */
export function sendFormValues(walkthroughId: string): Promise<void> {
  const entry = entryFor(walkthroughId);
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  entry.sending ??= (async () => {
    try {
      while (entry.waiting.size) {
        const rows = [...entry.waiting.values()].slice(0, SEND_ROWS);
        const answer = await put(walkthroughId, rows);
        entry.refused = answer === "refused";
        if (answer !== "saved") return;
        entry.saves += 1;
        const saved = new Map(entry.saved);
        const sent = keyed(rows);
        for (const [key, row] of sent) saved.set(key, row);
        keepSaved(walkthroughId, saved);
        // Typed again while it was on its way: the newer value still waits.
        const done = (key: string, now: FormValueRow | undefined) => sent.has(key) && now?.value === sent.get(key)!.value;
        for (const [key, row] of [...entry.waiting]) if (done(key, row)) entry.waiting.delete(key);
        waitingRows.change(walkthroughId, (list) => list.filter((row) => !done(formValueKey(row), row)));
        emit(walkthroughId);
      }
    } catch {
      // Lost connection: sent again when it comes back.
    }
  })().finally(() => {
    entry.sending = null;
  });
  return entry.sending;
}

/** Fills in fields: shown and kept on this device at once, then saved. */
export function setFormValues(walkthroughId: string, rows: readonly FormValueRow[]): void {
  if (!rows.length) return;
  const entry = entryFor(walkthroughId);
  for (const row of rows) entry.waiting.set(formValueKey(row), row);
  waitingRows.change(walkthroughId, (list) => mergeFormValues(list, rows));
  announceLocalRowAdded();
  emit(walkthroughId);
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => void sendFormValues(walkthroughId), SAVE_DELAY_MS);
}

/**
 * Gives a walk values from elsewhere (a file moved into the account). True once
 * the server has them, or this browser keeps them until it does.
 */
export async function handOverFormValues(walkthroughId: string, rows: FormValueRow[]): Promise<boolean> {
  setFormValues(walkthroughId, rows);
  await sendFormValues(walkthroughId);
  const kept = new Map(waitingRows.list(walkthroughId).map((row) => [formValueKey(row), row.value]));
  return [...entryFor(walkthroughId).waiting.values()].every((row) => kept.get(formValueKey(row)) === row.value);
}

export function formValuesWaiting(walkthroughId: string): number {
  return entries.get(walkthroughId)?.waiting.size ?? waitingRows.list(walkthroughId).length;
}

/** The newest values of one file, for Export PDF and Print. */
export async function formValuesForExport(walkthroughId: string, assetId: string): Promise<FormValueRow[]> {
  await read(walkthroughId);
  return [...(entryFor(walkthroughId).snapshot.byAsset.get(assetId) ?? [])];
}

/** Reads a walk's values and keeps them in step while it is open. Returns a stop. */
export function openFormValues(walkthroughId: string): () => void {
  const entry = entryFor(walkthroughId);
  entry.open += 1;
  if (entry.open === 1) {
    entry.refused = false;
    void read(walkthroughId).then(() => sendFormValues(walkthroughId));
    if (!isDeviceWalkthrough(walkthroughId)) {
      const again = () => void read(walkthroughId);
      try {
        const supabase = getClient();
        entry.stop =
          typeof supabase.channel === "function"
            ? listenToRowNotes(supabase, { scope: "walkthrough", id: walkthroughId, table: TABLE, onNote: again, onRejoined: again })
            : null;
      } catch {
        // No live notes: the values still read and save.
      }
    }
  }
  return () => {
    entry.open -= 1;
    if (entry.open > 0) return;
    entry.stop?.();
    entry.stop = null;
    if (entry.waiting.size) void sendFormValues(walkthroughId);
  };
}

if (typeof window !== "undefined") {
  const sendAll = (evenRefused: boolean) => {
    for (const [walkthroughId, entry] of entries) {
      if (entry.open > 0 && entry.waiting.size && !entry.timer && (evenRefused || !entry.refused)) {
        void sendFormValues(walkthroughId);
      }
    }
  };
  window.addEventListener("online", () => {
    for (const [walkthroughId, entry] of entries) if (entry.open > 0) void read(walkthroughId);
    sendAll(true);
  });
  window.addEventListener("pagehide", () => {
    for (const [walkthroughId, entry] of entries) if (entry.timer) void sendFormValues(walkthroughId);
  });
  // The same walk in another tab of this browser.
  window.addEventListener("storage", (event) => {
    for (const [walkthroughId, entry] of entries) {
      if (waitingRows.idFromKey(walkthroughId, event.key) === null) continue;
      if (event.newValue !== null) entry.waiting = keyed(mergeFormValues([...entry.waiting.values()], waitingRows.list(walkthroughId)));
      else if (entry.open > 0) {
        entry.waiting = keyed(waitingRows.list(walkthroughId));
        void read(walkthroughId);
      }
      emit(walkthroughId);
    }
  });
  retryWhileOnline(() => sendAll(false));
}

function subscribe(walkthroughId: string, listener: () => void) {
  let set = listeners.get(walkthroughId);
  if (!set) listeners.set(walkthroughId, (set = new Set()));
  set.add(listener);
  return () => void set.delete(listener);
}

export const getFormValues = (walkthroughId: string): FormValuesSnapshot => entryFor(walkthroughId).snapshot;

export function useFormValues(walkthroughId: string, enabled: boolean): FormValuesSnapshot {
  useEffect(() => (enabled && walkthroughId ? openFormValues(walkthroughId) : undefined), [enabled, walkthroughId]);
  return useSyncExternalStore(
    (listener) => (enabled ? subscribe(walkthroughId, listener) : () => undefined),
    () => (enabled ? getFormValues(walkthroughId) : EMPTY),
    () => EMPTY,
  );
}

export function resetFormValuesForTests() {
  for (const entry of entries.values()) {
    if (entry.timer) clearTimeout(entry.timer);
    entry.stop?.();
  }
  entries.clear();
  listeners.clear();
  client = null;
}
