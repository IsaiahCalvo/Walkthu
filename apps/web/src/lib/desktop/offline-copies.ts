"use client";

import { useSyncExternalStore } from "react";
import { loadBootstrap } from "@/spa/load-bootstrap";
import { desktopHooks, isDesktopApp, type KeptCopy } from "./desktop-app";
import { KEPT_WALKS } from "./kept-store";

// "Make available offline" (KAL-1001), for one walk at a time. The desktop app
// already runs the machinery that keeps walks on the computer (desktop-offline.ts).
// A browser runs it only after a person asks to keep a walk: that starts the
// same worker (desktop-sw.js), so the site itself opens with no internet too,
// and removing the last copy stops it again.

/** Holds the account that keeps walks in this browser. */
const HERE = "walkthru.offline.browser.v1";
/** Who was signed in, for a start with no internet (kept-account.ts). */
export const KEPT_ACCOUNT = "walkthru.desktop.account.v1";
const WORKER = "/desktop-sw.js";
const SITE_FILES = "kalvoe-desktop-files:";
/** 18 MB of site files on a slow line; past this the person hears it failed. */
const WORKER_START_MS = 180_000;

export type OfflineCopyState = "saving" | "kept";
type Copies = ReadonlyMap<string, OfflineCopyState>;

const NONE: Copies = new Map();
let copies: Copies = NONE;
const listeners = new Set<() => void>();
const changed = () => {
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

function setCopy(id: string, state: OfflineCopyState | null) {
  if ((copies.get(id) ?? null) === state) return;
  const next = new Map(copies);
  if (state) next.set(id, state);
  else next.delete(id);
  copies = next;
  changed();
}

/** The walks kept on purpose, once the machinery has read its list. */
export function setKeptCopies(ids: readonly string[]) {
  const next = new Map<string, OfflineCopyState>(ids.map((id) => [id, "kept"]));
  for (const [id, state] of copies) if (state === "saving") next.set(id, state);
  copies = next;
  changed();
}

export const useOfflineCopies = (): Copies => useSyncExternalStore(subscribe, () => copies, () => NONE);

const browserAccount = () => {
  try {
    return window.localStorage.getItem(HERE);
  } catch {
    return null;
  }
};

/** Whether walks are kept here at all: always in the desktop app. */
export function keepsWalksHere(): boolean {
  return isDesktopApp() || (typeof window !== "undefined" && browserAccount() !== null);
}

export const useKeepsWalksHere = () => useSyncExternalStore(subscribe, keepsWalksHere, () => false);

async function startWorker(): Promise<void> {
  const registration = await window.navigator.serviceWorker.register(WORKER, { updateViaCache: "none" });
  const worker = registration.installing ?? registration.waiting ?? registration.active;
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("The site’s files took too long.")), WORKER_START_MS);
    const look = () => {
      if (registration.active || worker?.state === "activated") resolve();
      else if (worker?.state === "redundant") reject(new Error("A file of the site did not arrive."));
      else return;
      window.clearTimeout(timer);
      worker?.removeEventListener("statechange", look);
    };
    worker?.addEventListener("statechange", look);
    look();
  });
}

/** Turns the machinery on in this browser for this account. */
async function turnOn(userId: string) {
  await startWorker();
  const [bootstrap, { keepAccount }] = await Promise.all([
    loadBootstrap<{ user: { id: string } | null }>(),
    import("./kept-account"),
  ]);
  if (bootstrap?.user?.id !== userId) throw new Error("Couldn’t read the account.");
  keepAccount(bootstrap);
  window.localStorage.setItem(HERE, userId);
  changed();
}

/** Nothing is kept in this browser any more: the site works as it did before. */
export async function stopKeepingHere() {
  if (!isDesktopApp() && browserAccount() !== null) await clearHere();
}

async function clearHere() {
  window.localStorage.removeItem(HERE);
  window.localStorage.removeItem(KEPT_ACCOUNT);
  copies = NONE;
  changed();
  const registration = await window.navigator.serviceWorker?.getRegistration(WORKER);
  await registration?.unregister();
  for (const name of await window.caches.keys()) {
    if (name === KEPT_WALKS || name.startsWith(SITE_FILES)) await window.caches.delete(name);
  }
}

/** The account changed: a browser that kept walks for another one stops. */
export async function keepOnlyBrowserAccount(userId: string | null) {
  if (browserAccount() !== userId) await stopKeepingHere();
}

async function machinery(): Promise<NonNullable<typeof desktopHooks.copies>> {
  for (let wait = 0; wait < 100; wait += 1) {
    if (desktopHooks.copies) return desktopHooks.copies;
    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }
  throw new Error("The offline part did not start.");
}

/**
 * Keeps a walk whole on this device: what is in it, its plans, photos, videos
 * and recordings, and the site itself. False when any of it didn't come; then
 * nothing says it is available.
 */
export async function makeAvailableOffline(userId: string, walkthroughId: string): Promise<boolean> {
  if (copies.has(walkthroughId)) return true;
  setCopy(walkthroughId, "saving");
  let kept = false;
  const wasOn = keepsWalksHere();
  try {
    if (!wasOn) await turnOn(userId);
    kept = await (await machinery()).keep(walkthroughId);
  } catch (error) {
    console.warn("[offline] couldn’t keep a walk", walkthroughId, error);
  }
  setCopy(walkthroughId, kept ? "kept" : null);
  // Also after a start that failed halfway: its worker must not stay.
  if (!kept && !wasOn && copies.size === 0) await clearHere().catch(() => {});
  return kept;
}

/** What is kept on purpose here. Empty, with nothing started, where walks aren't kept. */
export async function listOfflineCopies(): Promise<KeptCopy[]> {
  return keepsWalksHere() ? (await machinery()).list() : [];
}

/** "unsent": it holds changes the server doesn't have, so it stays. */
export async function removeOfflineCopy(walkthroughId: string): Promise<"removed" | "unsent"> {
  if (!(await (await machinery()).remove(walkthroughId))) return "unsent";
  setCopy(walkthroughId, null);
  if (copies.size === 0) await stopKeepingHere();
  return "removed";
}
