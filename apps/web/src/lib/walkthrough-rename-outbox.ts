import {
  renameWalkthroughAction,
  type RenameWalkthroughResult,
} from "@/app/actions/walkthrough-management-actions";
import { isNewWalk } from "@/lib/desktop/new-walk-list";
import { isUnreachable, orUnreachable, UNREACHABLE } from "@/lib/server-reach";
import { announceWalkthroughRename } from "@/lib/walkthrough-rename-sync";

/**
 * Walk renames made with no connection (#1029).
 *
 * A rename that can't reach the server is kept on this device, shown at once
 * on the card, the tab and the viewer, and sent by itself when the connection
 * comes back, like the Node and mark outboxes. It keeps the name the walk had
 * on the server, so a rename made meanwhile on another device still wins
 * (#514). A second offline rename of the same walk replaces the first.
 */

export type WalkthroughRenameInput = {
  walkthroughId: string;
  name: string;
  /** The walk's name on the server before this device renamed it. */
  expectedName?: string;
};

export type PendingWalkthroughRename = WalkthroughRenameInput & {
  /**
   * Names this device sent but got no answer for. Such a request may still
   * have landed, so the server holding one of these is this device's own
   * work, not a rename made elsewhere. A name kept with no connection never
   * left the device and is not one of them.
   */
  mine?: string[];
};

const MINE_LIMIT = 10;
/** While online, kept renames are tried again this often. */
const RETRY_MS = 30_000;

export type SaveWalkthroughRenameResult =
  | RenameWalkthroughResult
  | { ok: true; queued: true };

export type WalkthroughRenameRefusal = { walkthroughId: string; reason: string };

/** Sent on window when a rename kept offline is refused once it goes up. */
export const WALKTHROUGH_RENAME_REFUSED_EVENT = "walkthru:walk-rename-refused";

const STORAGE_KEY = "walkthru:pending-walk-renames";

function readAll(): PendingWalkthroughRename[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return (parsed as PendingWalkthroughRename[]).filter(
      (row) =>
        row &&
        typeof row.walkthroughId === "string" &&
        typeof row.name === "string" &&
        (row.expectedName === undefined || typeof row.expectedName === "string") &&
        (row.mine === undefined ||
          (Array.isArray(row.mine) && row.mine.every((name) => typeof name === "string"))),
    );
  } catch {
    return [];
  }
}

function writeAll(rows: PendingWalkthroughRename[]) {
  if (typeof window === "undefined") return;
  try {
    if (rows.length) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage full or blocked: the rename still shows until this page closes.
  }
}

function readRow(walkthroughId: string) {
  return readAll().find((row) => row.walkthroughId === walkthroughId) ?? null;
}

function writeRow(row: PendingWalkthroughRename) {
  writeAll([...readAll().filter(({ walkthroughId }) => walkthroughId !== row.walkthroughId), row]);
}

function removeRow(walkthroughId: string) {
  writeAll(readAll().filter((row) => row.walkthroughId !== walkthroughId));
}

export function listPendingWalkthroughRenames(): PendingWalkthroughRename[] {
  return readAll();
}

/** 1 while this walk has a rename waiting on this device, else 0. */
export function pendingWalkthroughRenameCount(walkthroughId: string): number {
  return readRow(walkthroughId) ? 1 : 0;
}

/** Shows the names still waiting on this device in place of the server's. */
export function withPendingWalkthroughRenames<T extends { id: string; name: string }>(
  walkthroughs: T[],
): T[] {
  const pending = new Map(readAll().map((row) => [row.walkthroughId, row.name]));
  if (!pending.size) return walkthroughs;
  return walkthroughs.map((walkthrough) => {
    const name = pending.get(walkthrough.id);
    return name !== undefined && name !== walkthrough.name ? { ...walkthrough, name } : walkthrough;
  });
}

function browserOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** A rename with no answer by now is kept and sent again later. */
const ANSWER_TIMEOUT_MS = 20_000;

/**
 * The rename, or Unreachable when the connection drops (or the answer never
 * comes) first. A request already sent may still land; sending it again
 * later is safe, because the server then already has this name (sendOne).
 */
function renameOrUnreachable({ walkthroughId, name, expectedName }: WalkthroughRenameInput) {
  if (browserOffline()) return Promise.resolve(UNREACHABLE);
  const call = orUnreachable(renameWalkthroughAction({ walkthroughId, name, expectedName }));
  if (typeof window === "undefined") return call;
  let stop = () => {};
  const gaveUp = new Promise<typeof UNREACHABLE>((resolve) => {
    const onOffline = () => resolve(UNREACHABLE);
    const timer = window.setTimeout(onOffline, ANSWER_TIMEOUT_MS);
    window.addEventListener("offline", onOffline);
    stop = () => {
      window.clearTimeout(timer);
      window.removeEventListener("offline", onOffline);
    };
  });
  return Promise.race([call, gaveUp]).finally(stop);
}

function withMine(mine: string[] | undefined, name: string) {
  return [...(mine ?? []).filter((item) => item !== name), name].slice(-MINE_LIMIT);
}

/** `sent`: the request went out and its answer never came. */
function queue(input: WalkthroughRenameInput, sent: boolean) {
  const waiting = readRow(input.walkthroughId);
  // Keep the first rename's server name: the walk still has it up there.
  writeRow({
    walkthroughId: input.walkthroughId,
    name: input.name,
    expectedName: waiting ? waiting.expectedName : input.expectedName,
    mine: sent ? withMine(waiting?.mine, input.name) : waiting?.mine,
  });
  listenForConnection();
  scheduleRetry();
}

/**
 * Renames sent straight to the server with no answer yet. On a dead connection
 * that takes a while, and the walk may be renamed again meanwhile: the older
 * name then waits under the newer one, never over it (KAL-1048).
 */
const straight = new Map<string, { input: WalkthroughRenameInput; joined: boolean; answered: Promise<unknown> }>();

/**
 * Renames a walk, or keeps the rename on this device when the server can't
 * be reached. A rename kept here answers `{ ok: true, queued: true }`.
 */
export async function saveWalkthroughRename(
  input: WalkthroughRenameInput,
): Promise<SaveWalkthroughRenameResult> {
  const before = straight.get(input.walkthroughId);
  if (before && !before.joined) {
    before.joined = true;
    queue(before.input, true);
  }
  if (readRow(input.walkthroughId)) {
    // An older rename still waits: this one joins it, so the older one
    // can never land last.
    queue(input, false);
    void flushPendingWalkthroughRenames();
    return { ok: true, queued: true };
  }
  const sent = !browserOffline();
  const answer = renameOrUnreachable(input);
  const own = { input, joined: false, answered: answer.catch(() => {}) };
  straight.set(input.walkthroughId, own);
  const result = await answer.finally(() => straight.delete(input.walkthroughId));
  if (!isUnreachable(result)) return result;
  if (!own.joined) queue(input, sent);
  return { ok: true, queued: true };
}

async function sendOne(row: PendingWalkthroughRename): Promise<"kept" | "sent" | "again"> {
  const before = straight.get(row.walkthroughId);
  if (before) {
    await before.answered;
    return "again";
  }
  const result = await renameOrUnreachable(row);
  if (isUnreachable(result)) {
    const now = readRow(row.walkthroughId);
    if (now) writeRow({ ...now, mine: withMine(now.mine, row.name) });
    return "kept";
  }
  const currentName = result.ok ? undefined : result.currentName;
  // A request that landed before the connection dropped makes the server
  // answer with this very name: that is a success too.
  const landed = result.ok || currentName === row.name;
  const now = readRow(row.walkthroughId);
  if (landed) {
    if (now && now.name !== row.name) {
      // Renamed again on this device while this one was on its way.
      writeRow({ ...now, expectedName: row.name });
      return "again";
    }
    removeRow(row.walkthroughId);
    announceWalkthroughRename(row.walkthroughId, row.name);
    return "sent";
  }
  if (currentName !== undefined && row.mine?.includes(currentName)) {
    // An earlier rename from this device landed after all: send this one
    // against it rather than calling it a change made elsewhere.
    writeRow({ ...(now ?? row), expectedName: currentName });
    return "again";
  }
  if (currentName === undefined && now && now.name !== row.name) {
    // Turned down for a reason of its own (not a rename made elsewhere),
    // and a newer rename came meanwhile: send that one.
    return "again";
  }
  removeRow(row.walkthroughId);
  const shown = currentName ?? row.expectedName;
  if (shown) announceWalkthroughRename(row.walkthroughId, shown);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<WalkthroughRenameRefusal>(WALKTHROUGH_RENAME_REFUSED_EVENT, {
        detail: { walkthroughId: row.walkthroughId, reason: result.ok ? "" : result.reason },
      }),
    );
  }
  return "sent";
}

let flushing: Promise<void> | null = null;

async function sendAll() {
  // Each walk is tried at most a few times per flush, so a walk renamed
  // over and over while its save is on the way can't keep this busy.
  const tries = new Map<string, number>();
  for (;;) {
    if (browserOffline()) return;
    // The desktop app sends a walk started offline first, and its name after.
    const row = readAll().find(({ walkthroughId }) => !isNewWalk(walkthroughId) && (tries.get(walkthroughId) ?? 0) < 3);
    if (!row) return;
    tries.set(row.walkthroughId, (tries.get(row.walkthroughId) ?? 0) + 1);
    const outcome = await sendOne(row);
    if (outcome === "kept") return;
  }
}

/** Asked for while a flush ran: it may have read the kept rows already. */
let flushAgain = false;

/** Sends every rename kept on this device. Safe to call at any time. */
export function flushPendingWalkthroughRenames(): Promise<void> {
  if (flushing) {
    flushAgain = true;
    return flushing;
  }
  const run = (async () => {
    // Let the lock below be set first, so a rename saved while this one
    // starts joins it instead of starting a second flush beside it.
    await Promise.resolve();
    try {
      do {
        flushAgain = false;
        await sendAll();
      } while (flushAgain && !browserOffline());
    } finally {
      flushing = null;
      scheduleRetry();
    }
  })();
  flushing = run;
  return run;
}

let retryTimer: number | null = null;

/**
 * A rename kept while the browser says it is online (a slow or failed
 * answer) gets no "online" event, so it is tried again on a timer.
 */
function scheduleRetry() {
  if (retryTimer !== null || typeof window === "undefined" || browserOffline()) return;
  if (!readAll().length) return;
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    void flushPendingWalkthroughRenames();
  }, RETRY_MS);
}

let listening = false;

function listenForConnection() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  // The sync status card's Try again sends "online" too (use-sync-status.ts).
  window.addEventListener("online", () => void flushPendingWalkthroughRenames());
}

/**
 * Sends renames kept by an earlier visit, and every later one when the
 * connection comes back. Call once the app is up.
 */
export function resumePendingWalkthroughRenames() {
  listenForConnection();
  const rows = readAll();
  // The tab and the viewer show the kept name until it goes up.
  for (const row of rows) announceWalkthroughRename(row.walkthroughId, row.name);
  if (rows.length) void flushPendingWalkthroughRenames();
}
