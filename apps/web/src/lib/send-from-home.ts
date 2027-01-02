import { isNewWalk } from "@/lib/desktop/new-walk-list";
import { isViewerOpen } from "@/lib/desktop/marks-shown";
import { openWalks } from "@/lib/open-walk-lock";
import { serverReached, subscribeServerReached } from "@/lib/server-watch";
import { waitingWalks } from "@/lib/waiting-walks";
import { createClient } from "@/utils/supabase/client";

// Work made with no connection waits on the device. It used to go up only once
// its walk was opened again, so a person who came back to Home with a signal
// took it for sent (KAL-1017). This sends it from anywhere in the app. Walks
// kept whole on the device are desktop-offline.ts's, which calls `look` here
// for the others.

/** Open tabs load their viewers first, which send their own work. */
const FIRST_LOOK_MS = 10_000;
const LOOK_EVERY_MS = 20_000;
const WAIT_MAX_MS = 5 * 60_000;
/** Work the server won't take (a refused recording) stays for the person to see: no more tries until the connection comes back again. */
const TRIES = 6;
/** The outboxes also hold work of files with no account, under names of their own. */
export const SERVER_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type SendFromHomeEnv = {
  waiting: () => Promise<string[]>;
  open: () => Promise<Set<string>>;
  /** Which of these walks this account may change now. Null when nothing answered. */
  mayChange: (ids: readonly string[]) => Promise<Set<string> | null>;
  send: (walkthroughId: string) => Promise<number>;
};

/**
 * The outboxes don't say whose work they hold, and a refused change is
 * dropped. So another account's walk on a shared computer, a locked one and
 * one opened only to look at are left alone.
 */
async function walksToChange(userId: string, ids: readonly string[]): Promise<Set<string> | null> {
  const db = createClient();
  const may = new Set<string>();
  const others: { id: string; organization_id: string | null }[] = [];
  for (let at = 0; at < ids.length; at += 100) {
    const { data, error } = await db.from("walkthroughs").select("id,owner_id,organization_id")
      .in("id", ids.slice(at, at + 100)).is("deleted_at", null).is("locked_at", null);
    if (error) return null;
    for (const row of (data ?? []) as { id: string; owner_id: string; organization_id: string | null }[]) {
      if (row.owner_id === userId) may.add(row.id);
      else others.push(row);
    }
  }
  for (const { id, organization_id: company } of others) {
    const role = await db.rpc("current_user_walkthrough_share_role", { p_walkthrough_id: id });
    if (role.data === "editor") may.add(id);
    else if (company) {
      const { data } = await db.from("organization_members").select("role")
        .eq("organization_id", company).eq("user_id", userId).eq("status", "active").maybeSingle();
      if (data) may.add(id);
    }
  }
  return may;
}

export function createHomeSender(userId: string, given: Partial<SendFromHomeEnv> = {}) {
  const env: SendFromHomeEnv = {
    waiting: waitingWalks,
    open: openWalks,
    mayChange: (ids) => walksToChange(userId, ids),
    // The viewer's outboxes: loaded only once something waits.
    send: (id) => import("@/lib/desktop/send-waiting").then(({ sendWaiting }) => sendWaiting(id)),
    ...given,
  };
  // Tried less and less often while a walk's work stays.
  const tries = new Map<string, { count: number; until: number }>();
  const tried = (id: string) => {
    const count = (tries.get(id)?.count ?? 0) + 1;
    tries.set(id, { count, until: Date.now() + Math.min(LOOK_EVERY_MS * 2 ** (count - 1), WAIT_MAX_MS) });
  };
  const due = (id: string) => {
    const last = tries.get(id);
    return !last || (last.count < TRIES && last.until <= Date.now());
  };
  let looking = false;
  let stopped = false;

  /** Sends what waits, but for the walks in `not`. Asks the server nothing while nothing waits. */
  async function look(now = false, not: ReadonlySet<string> = new Set()) {
    if (looking || stopped || !serverReached()) return;
    looking = true;
    if (now) tries.clear();
    try {
      const waiting = (await env.waiting()).filter((id) => SERVER_ID.test(id) && !not.has(id) && !isNewWalk(id) && due(id));
      if (waiting.length === 0) return;
      const open = await env.open();
      const closed = waiting.filter((id) => !open.has(id) && !isViewerOpen(id));
      if (closed.length === 0) return;
      const may = await env.mayChange(closed);
      if (!may) return;
      for (const id of closed) {
        if (stopped || !serverReached()) return;
        if (may.has(id) && (await env.send(id).catch(() => 1)) === 0) tries.delete(id);
        else tried(id);
      }
    } catch (error) {
      console.warn("[send-from-home] couldn’t send waiting work", error);
    } finally {
      looking = false;
    }
  }

  return { look, stop: () => { stopped = true; } };
}

/** Runs it for the signed-in account, for as long as the app is open. */
export function startSendingFromHome(userId: string, given?: Partial<SendFromHomeEnv>): () => void {
  const sender = createHomeSender(userId, given);
  const first = window.setTimeout(() => void sender.look(true), FIRST_LOOK_MS);
  const every = window.setInterval(() => void sender.look(), LOOK_EVERY_MS);
  const back = subscribeServerReached(() => { if (serverReached()) void sender.look(true); });
  return () => {
    sender.stop();
    window.clearTimeout(first);
    window.clearInterval(every);
    back();
  };
}
