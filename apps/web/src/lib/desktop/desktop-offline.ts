import { getSignedReadUrlForRecordingAction } from "@/app/actions/audio-actions";
import { retryWaitingChanges } from "@/components/viewer/use-sync-status";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { keepComments } from "@/components/viewer/comments/comments-store";
import { DESKTOP_SAVED_EVENT, desktopHooks, isDesktopApp, type KeptComments } from "./desktop-app";
import { readKeptAccount } from "./kept-account";
import { callOffActions, desktopAction, type SavedDetail } from "./kept-actions";
import { commentsKey, keepJson, openKept, readKeptJson, tellWorker } from "./kept-store";
import { createHomeSender } from "@/lib/send-from-home";
import { createKeptWalks, type KeptWalks, type WalkPart } from "./kept-walks";
import { isViewerOpen } from "./marks-shown";
import { isNewWalk, setNewWalks } from "./new-walk-list";
import { setKeptCopies } from "./offline-copies";
import { createNewWalks, type NewWalks } from "./new-walks";
import { countUnsent, readComments, sendWaiting } from "./send-waiting";
import { serverAnswers } from "./server-answers";

// Runs the offline side for the signed-in account: keeps walks on this
// computer (each one opened in the desktop app; in a browser only those made
// available offline), reads it again after saves, and once the
// server answers again sends what waits and brings the open walks up to date.
// While nothing is kept back it asks the server for nothing.

/** Lets the walk draw first; its own requests come before these. */
const KEEP_AFTER_MS = 2_000;
/** The last save's own follow-ups land first. */
export const REFRESH_AFTER_MS = 4_000;
/** The shared database is easily overloaded: at most one read of a walk in this time. */
export const REFRESH_EVERY_MS = 30_000;
/** Open tabs load their viewers first, which send their own work. */
const FIRST_LOOK_MS = 10_000;
const LOOK_EVERY_MS = 20_000;
const WAIT_MAX_MS = 5 * 60_000;
const BOTH: WalkPart[] = ["details", "marks"];

export type DesktopOfflineEnv = {
  kept: KeptWalks;
  newWalks: Pick<NewWalks, "start" | "waiting" | "add" | "drop" | "send">;
  answers: () => Promise<boolean>;
  count: (walkthroughId: string) => Promise<number>;
  send: (walkthroughId: string) => Promise<number>;
  isOpen: (walkthroughId: string) => boolean;
  /** Reads the comments of a walk, which keeps them. */
  comments: (walkthroughId: string) => Promise<void>;
  /** Sends the work of walks that aren't kept here (send-from-home.ts). */
  others: Pick<ReturnType<typeof createHomeSender>, "look" | "stop">;
  /** Keep every walk that is opened: the desktop app does, a browser doesn't. */
  keepsOpened: boolean;
};

async function recordingLink(recordingId: string): Promise<string | null> {
  const answer = await getSignedReadUrlForRecordingAction({ recordingId });
  return answer?.ok ? answer.signedReadUrl : null;
}

function ownPerson(id: string) {
  const user = readKeptAccount<{ user: { id: string; displayName?: string | null; email?: string | null } | null }>()?.user;
  return { id, name: user?.displayName || null, email: user?.email ?? null };
}

type Refresh = { parts: Set<WalkPart>; firstAt: number; timer: number };

export function startDesktopOffline(userId: string, given: Partial<DesktopOfflineEnv> = {}) {
  const kept = given.kept ?? createKeptWalks(userId, { recordingLink, hasUnsent: async (id) => (await countUnsent(id)) > 0 });
  const env: DesktopOfflineEnv = {
    kept,
    newWalks: given.newWalks ?? createNewWalks(userId, kept),
    answers: serverAnswers,
    count: countUnsent,
    send: sendWaiting,
    isOpen: isViewerOpen,
    comments: readComments,
    others: createHomeSender(userId),
    keepsOpened: isDesktopApp(),
    ...given,
  };
  const { newWalks } = env;
  desktopHooks.action = desktopAction;
  // The list of waiting walks is known before anything is sent or added.
  const started = newWalks.start().catch((error) => console.warn("[desktop] couldn’t read the new walks", error));
  if (env.keepsOpened) {
    desktopHooks.startWalk = async (plan, later) => {
      await started;
      return newWalks.add(plan, later);
    };
    desktopHooks.dropNewWalk = newWalks.drop;
  }
  /** How much of each walk waited at the last look. */
  const unsent = new Map<string, number>();
  desktopHooks.comments = {
    async keep(id, comments) {
      if (stopped || !(await isKept(id))) return;
      await keepJson(await openKept(), commentsKey(id), comments);
    },
    async read(id) {
      // Nobody else can have been there, and the server has no list to give.
      if (isNewWalk(id)) return { owner: userId, comments: [], people: [ownPerson(userId)] };
      return readKeptJson<KeptComments>(await openKept(), commentsKey(id));
    },
  };
  desktopHooks.copies = {
    async keep(id) {
      const since = Date.now();
      await kept.opened(id);
      readAt.set(id, since);
      const whole = await kept.keep(id, since, () => stopped).catch(() => false);
      // Marked only once it is whole, so a try that was cut off never says
      // the walk is available.
      if (whole) {
        await env.comments(id);
        await kept.upToDate(id);
        await kept.pin(id);
      } else if (!env.keepsOpened) await kept.drop(id);
      return whole;
    },
    async remove(id) {
      if (isNewWalk(id) || (await env.count(id)) > 0) return false;
      await kept.drop(id);
      return true;
    },
    async list() {
      const pinned = Object.entries((await kept.list()).walks)
        .filter(([, walk]) => walk.pinned)
        .sort(([, a], [, b]) => b.openedAt - a.openedAt);
      return Promise.all(pinned.map(async ([id, walk]) => ({
        id,
        name: await kept.nameOf(id),
        bytes: Object.values(walk.files).reduce((sum, size) => sum + size, 0),
        waiting: isNewWalk(id) || (await env.count(id)) > 0,
      })));
    },
  };
  void kept.list().then(async ({ walks }) => {
    if (stopped) return;
    setKeptCopies(Object.keys(walks).filter((id) => walks[id].pinned));
    // Before an open tab sends its own, or its work would land unseen.
    for (const id of Object.keys(walks)) {
      const count = await env.count(id);
      if (!unsent.has(id)) unsent.set(id, count);
    }
    if (env.keepsOpened) return;
    // Left over from a try that was cut off.
    for (const id of Object.keys(walks)) if (!walks[id].pinned && (await env.count(id)) === 0) await kept.drop(id);
  }).catch(() => {});
  let stopped = false;
  let shown: string | null = null;
  let showTimer = 0;
  const refreshes = new Map<string, Refresh>();
  const readAt = new Map<string, number>();
  /** Open walks that were drawn from this computer because nothing answered. */
  const old = new Set<string>();
  // A send or a read that keeps failing is tried less and less often.
  const waits = new Map<string, { until: number; ms: number }>();
  const waited = (what: string) => (waits.get(what)?.until ?? 0) <= Date.now();
  const tried = (what: string, done: boolean) => {
    if (done) return void waits.delete(what);
    const ms = Math.min((waits.get(what)?.ms ?? LOOK_EVERY_MS / 2) * 2, WAIT_MAX_MS);
    waits.set(what, { until: Date.now() + ms, ms });
  };

  const isKept = async (id: string) => id in (await kept.list()).walks;

  /** Keeps the walk on screen, once its viewer has it. */
  function show(id: string | null) {
    if (id === shown) return;
    shown = id;
    window.clearTimeout(showTimer);
    if (!id) return;
    const since = Date.now();
    if (!env.keepsOpened) {
      void isKept(id).then((is) => is && !stopped && shown === id && keepShown(id, since), () => {});
      return;
    }
    keepShown(id, since);
  }

  function keepShown(id: string, since: number) {
    const look = () => {
      if (stopped || shown !== id) return;
      if (!env.isOpen(id)) {
        showTimer = window.setTimeout(look, KEEP_AFTER_MS);
        return;
      }
      void keepWhole(id, since);
    };
    // Noted at once, so the rest of its answers are kept as they pass.
    const first = () => {
      if (stopped || shown !== id) return;
      if (!env.isOpen(id)) {
        showTimer = window.setTimeout(first, 250);
        return;
      }
      void kept.opened(id).catch(() => {});
      showTimer = window.setTimeout(look, KEEP_AFTER_MS);
    };
    first();
  }

  async function keepWhole(id: string, since: number) {
    try {
      const known = await kept.has(id);
      // Kept before: its second half passes by a few seconds after opening,
      // so it isn't asked for twice.
      if (known) await new Promise((resolve) => window.setTimeout(resolve, 2 * KEEP_AFTER_MS));
      if (stopped) return;
      readAt.set(id, Date.now());
      // Read before the walk was noted as kept, most likely.
      await keepComments(id);
      const whole = await kept.keep(id, since, () => stopped);
      if (whole && !refreshes.has(id)) await kept.upToDate(id);
    } catch (error) {
      console.warn("[desktop] couldn’t keep a walk", id, error);
    }
  }

  function readAgainSoon(id: string, parts: readonly WalkPart[]) {
    const now = Date.now();
    const waiting = refreshes.get(id) ?? { parts: new Set<WalkPart>(), firstAt: now, timer: 0 };
    parts.forEach((part) => waiting.parts.add(part));
    window.clearTimeout(waiting.timer);
    const afterLast = Math.min(now + REFRESH_AFTER_MS, waiting.firstAt + REFRESH_EVERY_MS);
    const due = Math.max(afterLast, (readAt.get(id) ?? 0) + REFRESH_EVERY_MS);
    waiting.timer = window.setTimeout(() => void readAgain(id), due - now);
    refreshes.set(id, waiting);
  }

  /** True when the kept walk is whole and new again. */
  async function readAgain(id: string, parts?: readonly WalkPart[]): Promise<boolean> {
    const waiting = refreshes.get(id);
    refreshes.delete(id);
    window.clearTimeout(waiting?.timer);
    readAt.set(id, Date.now());
    const since = Date.now();
    try {
      const wanted = parts ?? [...(waiting?.parts ?? BOTH)];
      if (!(await kept.refresh(id, wanted)) || stopped) return false;
      const whole = await kept.keep(id, wanted.length === BOTH.length ? since : 0, () => stopped);
      if (whole && !refreshes.has(id)) await kept.upToDate(id);
      return whole;
    } catch (error) {
      console.warn("[desktop] couldn’t read a walk again", id, error);
      return false;
    }
  }

  const onSaved = (event: Event) => {
    const { walkthroughId, parts } = (event as CustomEvent<SavedDetail>).detail;
    const id = walkthroughId ?? shown;
    if (!id) return;
    void isKept(id).then(async (is) => {
      if (!is || stopped) return;
      readAgainSoon(id, parts);
      await kept.behind(id);
    }, () => {});
  };

  const onWorker = (event: MessageEvent) => {
    const { type, walkthroughId: id } = (event.data ?? {}) as { type?: string; walkthroughId?: string };
    if (!id) return;
    if (type === "walkthru:kept-shown") old.add(id);
    if (type === "walkthru:gone") {
      window.setTimeout(() => {
        if (stopped) return;
        void kept.isGone(id).then((gone) => (gone ? kept.drop(id) : undefined)).catch(() => {});
      }, LOOK_EVERY_MS);
    }
  };

  /**
   * Work of a walk reached the server. A save that names only a Node or a file
   * counts for the walk on show (onSaved), so one sent from Home, or by a tab
   * behind another, left the kept copy without it: with no internet again, a
   * person's own photo or recording was gone from the walk (KAL-1017).
   */
  async function landed(id: string) {
    if (id === shown) return;
    readAgainSoon(id, BOTH);
    await kept.behind(id);
  }

  let looking = false;
  /** Is there anything to do that needs the server? Then is it there? */
  async function look(now: boolean) {
    if (looking || stopped) return;
    looking = true;
    try {
      await started;
      const fresh = (await newWalks.waiting()).filter((id) => now || waited(`new ${id}`));
      const { walks } = await kept.list();
      void env.others.look(now, new Set(Object.keys(walks)));
      const waiting: string[] = [];
      for (const id of Object.keys(walks)) {
        if (isNewWalk(id)) continue;
        const count = await env.count(id);
        if (count < (unsent.get(id) ?? 0)) await landed(id);
        unsent.set(id, count);
        if (count > 0 && (now || waited(`send ${id}`))) waiting.push(id);
      }
      const behind = Object.keys(walks).filter(
        (id) =>
          walks[id].behind &&
          !isNewWalk(id) &&
          !refreshes.has(id) &&
          (now || waited(`read ${id}`)) &&
          (readAt.get(id) ?? 0) + REFRESH_EVERY_MS < Date.now(),
      );
      if (fresh.length + waiting.length + behind.length + old.size === 0 || !(await env.answers())) return;
      tellWorker("walkthru:server-back");
      for (const id of fresh) {
        if (stopped) return;
        const wasNew = isNewWalk(id);
        tried(`new ${id}`, await newWalks.send(id).catch(() => false));
        if (!wasNew || isNewWalk(id)) continue;
        // The server has the walk now: what was made in it can follow.
        if (id in walks) waiting.push(id);
        if (env.isOpen(id)) {
          old.add(id);
          retryWaitingChanges();
        }
      }
      for (const id of waiting) {
        if (stopped) return;
        const before = unsent.get(id) ?? 0;
        const left = await env.send(id).catch(() => null);
        tried(`send ${id}`, left === 0);
        if (left === null) continue;
        unsent.set(id, left);
        if (left < before) await landed(id);
      }
      for (const id of [...old]) {
        if (!env.isOpen(id)) old.delete(id);
        else if ((await env.count(id)) === 0) {
          old.delete(id);
          dispatchWalkthroughEvent("walkthrough.content.reload", { walkthroughId: id });
        }
      }
      for (const id of behind) {
        if (stopped) return;
        tried(`read ${id}`, await readAgain(id, BOTH));
      }
    } catch (error) {
      console.warn("[desktop] couldn’t look for waiting work", error);
    } finally {
      looking = false;
    }
  }

  const onOnline = () => void look(true);
  const firstLook = window.setTimeout(() => void look(true), FIRST_LOOK_MS);
  const everyLook = window.setInterval(() => void look(false), LOOK_EVERY_MS);
  window.addEventListener(DESKTOP_SAVED_EVENT, onSaved);
  window.addEventListener("online", onOnline);
  window.addEventListener("pagehide", callOffActions);
  const worker = window.navigator.serviceWorker as ServiceWorkerContainer | undefined;
  worker?.addEventListener("message", onWorker);
  worker?.startMessages?.();
  // Without it the browser may clear everything when the disk runs low.
  void window.navigator.storage?.persist?.().catch(() => false);

  return {
    show,
    look,
    stop() {
      stopped = true;
      env.others.stop();
      delete desktopHooks.action;
      delete desktopHooks.startWalk;
      delete desktopHooks.dropNewWalk;
      delete desktopHooks.copies;
      delete desktopHooks.comments;
      setNewWalks([]);
      window.clearTimeout(showTimer);
      window.clearTimeout(firstLook);
      window.clearInterval(everyLook);
      for (const { timer } of refreshes.values()) window.clearTimeout(timer);
      window.removeEventListener(DESKTOP_SAVED_EVENT, onSaved);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pagehide", callOffActions);
      worker?.removeEventListener("message", onWorker);
    },
  };
}

export type DesktopOffline = ReturnType<typeof startDesktopOffline>;
