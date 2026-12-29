"use client";

import { workStorage } from "@/lib/work-storage";
import { useEffect, useSyncExternalStore } from "react";
import { announceLocalRowAdded } from "@/lib/local-rows";
import { retryWhileOnline } from "@/lib/retry-while-online";
import {
  DEFAULT_LAYER_ID,
  DEFAULT_LAYER_STATE,
  normalizeLayerState,
  resolveActiveLayerId,
  type AnnotationLayerState,
} from "@/lib/annotation-layers";
import { mergeLayers, sameLayers } from "./merge-layers";
import {
  loadAnnotationLayersAction,
  saveAnnotationLayersAction,
} from "@/lib/device-walkthrough/layer-saves";

// One layer list per walkthrough (Nightly, flag "layers"). A change shows at
// once and is kept in this browser until the server has it, so layers work
// offline and sync when the connection comes back. The copy on this device is
// the one list for every tab of the browser, and a list someone else changed
// meanwhile is joined with this one (merge-layers.ts): no layer is lost
// (KAL-1048).

export type LayersSnapshot = {
  layers: AnnotationLayerState;
  activeLayerId: string;
  /** True while a change waits for the server. */
  pending: boolean;
};

type Cached = {
  layers: AnnotationLayerState;
  revision: number;
  pending: boolean;
  /** The server's list this one was changed from; null when not known. */
  base: AnnotationLayerState | null;
};

type Entry = {
  snapshot: LayersSnapshot;
  revision: number;
  base: AnnotationLayerState | null;
  /** The copy on this device as this page last read or wrote it. */
  copy: string | null;
  started: boolean;
  saving: boolean;
  readAt: number;
  /** Layers named by a mark that the server didn't know either (deleted ones). */
  unknown: Set<string>;
  timer: ReturnType<typeof setTimeout> | null;
};

const SAVE_DELAY_MS = 400;
/** Other people kept changing the layers under a save: the next look tries again. */
const JOINS_IN_A_ROW = 4;
/** Coming back to the tab reads the layers again, but not at every switch. */
const READ_AGAIN_MS = 60_000;
const CACHE_PREFIX = "walkthru:layers:";
const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
const EMPTY: LayersSnapshot = { layers: DEFAULT_LAYER_STATE, activeLayerId: DEFAULT_LAYER_ID, pending: false };

const cacheKey = (walkthroughId: string) => `${CACHE_PREFIX}${walkthroughId}`;
const activeKey = (walkthroughId: string) => `walkthru:active-layer:${walkthroughId}`;

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private windows and full storage: the change still shows and saves.
  }
}

/** A change that waits is work; a copy of the server's list is not, but an old one must not stay behind. */
function writeCopy(walkthroughId: string, copy: string, pending: boolean) {
  const key = cacheKey(walkthroughId);
  if (pending) return workStorage.setItem(key, copy);
  workStorage.removeItem(key);
  writeStorage(key, copy);
}

function parseCopy(raw: string | null): Cached | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { layers?: unknown; revision?: unknown; pending?: unknown; base?: unknown };
    const revision = typeof value.revision === "number" && Number.isSafeInteger(value.revision) ? value.revision : 0;
    return {
      layers: normalizeLayerState(value.layers),
      revision,
      pending: value.pending === true,
      base: value.base && typeof value.base === "object" ? normalizeLayerState(value.base) : null,
    };
  } catch {
    return null;
  }
}

function entryFor(walkthroughId: string): Entry {
  let entry = entries.get(walkthroughId);
  if (!entry) {
    const copy = typeof window === "undefined" ? null : workStorage.getItem(cacheKey(walkthroughId));
    const cached = parseCopy(copy);
    const layers = cached?.layers ?? DEFAULT_LAYER_STATE;
    const storedActive = typeof window === "undefined" ? null : readStorage(activeKey(walkthroughId));
    entry = {
      snapshot: {
        layers,
        activeLayerId: resolveActiveLayerId(layers, storedActive),
        pending: cached?.pending ?? false,
      },
      revision: cached?.revision ?? 0,
      base: cached?.base ?? null,
      copy,
      started: false,
      saving: false,
      readAt: 0,
      unknown: new Set(),
      timer: null,
    };
    entries.set(walkthroughId, entry);
  }
  return entry;
}

function emit(walkthroughId: string) {
  for (const listener of listeners.get(walkthroughId) ?? []) listener();
}

/** Takes over what another tab of this browser wrote. True when there was something. */
function takeOtherTab(walkthroughId: string): boolean {
  const entry = entryFor(walkthroughId);
  const copy = workStorage.getItem(cacheKey(walkthroughId));
  if (copy === entry.copy) return false;
  const cached = parseCopy(copy);
  // Cleared (signed out in another tab): this page keeps what it shows.
  if (!cached) return false;
  entry.copy = copy;
  entry.revision = cached.revision;
  entry.base = cached.base;
  entry.snapshot = {
    layers: cached.layers,
    pending: cached.pending,
    activeLayerId: resolveActiveLayerId(cached.layers, entry.snapshot.activeLayerId),
  };
  return true;
}

function setSnapshot(
  walkthroughId: string,
  patch: Partial<LayersSnapshot>,
  server?: { layers: AnnotationLayerState; revision: number },
) {
  const entry = entryFor(walkthroughId);
  const layers = patch.layers ?? entry.snapshot.layers;
  entry.snapshot = {
    ...entry.snapshot,
    ...patch,
    layers,
    activeLayerId: resolveActiveLayerId(layers, patch.activeLayerId ?? entry.snapshot.activeLayerId),
  };
  if (server) {
    entry.revision = server.revision;
    entry.base = server.layers;
  }
  entry.copy = JSON.stringify({ layers, revision: entry.revision, pending: entry.snapshot.pending, base: entry.base });
  writeCopy(walkthroughId, entry.copy, entry.snapshot.pending);
  emit(walkthroughId);
}

/** The server's list is another one than this was changed from: both changes stay. */
function join(walkthroughId: string, server: { layers: AnnotationLayerState; revision: number }) {
  const entry = entryFor(walkthroughId);
  const layers = mergeLayers(entry.base, entry.snapshot.layers, server.layers);
  setSnapshot(walkthroughId, { layers, pending: !sameLayers(layers, server.layers) }, server);
}

async function save(walkthroughId: string, joins = 0): Promise<void> {
  const entry = entryFor(walkthroughId);
  if (entry.saving) return;
  takeOtherTab(walkthroughId);
  if (!entry.snapshot.pending) {
    emit(walkthroughId);
    return;
  }
  entry.saving = true;
  const sent = entry.snapshot.layers;
  let result: Awaited<ReturnType<typeof saveAnnotationLayersAction>> | null = null;
  try {
    result = await saveAnnotationLayersAction({ walkthroughId, expectedRevision: entry.revision, layers: sent });
  } catch {
    result = null; // Offline: kept as pending, sent again when back online.
  } finally {
    entry.saving = false;
  }
  if (!result) return;
  takeOtherTab(walkthroughId);
  if (result.ok) {
    if (result.revision < entry.revision) return emit(walkthroughId); // Another tab has saved a newer one.
    const pending = !sameLayers(entry.snapshot.layers, sent);
    setSnapshot(walkthroughId, { pending }, { layers: sent, revision: result.revision });
    if (pending) void save(walkthroughId);
    return;
  }
  if ("conflict" in result) {
    if (result.revision < entry.revision) return emit(walkthroughId);
    join(walkthroughId, result);
    if (joins < JOINS_IN_A_ROW) void save(walkthroughId, joins + 1);
    return;
  }
  // Refused (no access, bad list): take the server's list back.
  void refresh(walkthroughId, true);
}

function scheduleSave(walkthroughId: string) {
  const entry = entryFor(walkthroughId);
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    entry.timer = null;
    void save(walkthroughId);
  }, SAVE_DELAY_MS);
}

async function refresh(walkthroughId: string, dropPending = false) {
  entryFor(walkthroughId).readAt = Date.now();
  let result: Awaited<ReturnType<typeof loadAnnotationLayersAction>> | null = null;
  try {
    result = await loadAnnotationLayersAction({ walkthroughId });
  } catch {
    result = null;
  }
  if (!result?.ok) return;
  takeOtherTab(walkthroughId);
  const entry = entryFor(walkthroughId);
  // Read before a save that has landed since.
  if (!dropPending && (entry.saving || result.revision < entry.revision)) return emit(walkthroughId);
  if (entry.snapshot.pending && !dropPending) {
    join(walkthroughId, result);
    void save(walkthroughId);
    return;
  }
  setSnapshot(walkthroughId, { layers: result.layers, pending: false }, result);
}

/** Loads the walkthrough's layers once, and sends unsaved changes when back online. */
export function startLayers(walkthroughId: string) {
  const entry = entryFor(walkthroughId);
  if (entry.started) return;
  entry.started = true;
  void refresh(walkthroughId);
}

/** Marks came in from someone else: one on a layer this page doesn't know means a new layer. */
export function readLayersForMarks(walkthroughId: string, layerIds: Iterable<string | undefined>) {
  const entry = entries.get(walkthroughId);
  if (!entry?.started) return;
  const known = new Set(entry.snapshot.layers.layers.map((layer) => layer.id));
  const before = entry.unknown.size;
  for (const id of layerIds) if (id && !known.has(id)) entry.unknown.add(id);
  if (entry.unknown.size > before) void refresh(walkthroughId);
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    for (const [walkthroughId, entry] of entries) {
      if (!entry.started) continue;
      if (entry.snapshot.pending) void save(walkthroughId);
      else void refresh(walkthroughId);
    }
  });
  window.addEventListener("storage", (event) => {
    if (!event.key?.startsWith(CACHE_PREFIX)) return;
    const walkthroughId = event.key.slice(CACHE_PREFIX.length);
    if (entries.has(walkthroughId) && takeOtherTab(walkthroughId)) emit(walkthroughId);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") return;
    for (const [walkthroughId, entry] of entries) {
      if (entry.started && !entry.snapshot.pending && Date.now() - entry.readAt > READ_AGAIN_MS) void refresh(walkthroughId);
    }
  });
  // A save that failed while the browser stayed online (#1002).
  retryWhileOnline(() => {
    for (const [walkthroughId, entry] of entries) {
      if (entry.started && entry.snapshot.pending && !entry.timer) void save(walkthroughId);
    }
  });
}

/** True while a layer change waits for the server (the sync status). */
export function layersWaiting(walkthroughId: string): boolean {
  return entries.get(walkthroughId)?.snapshot.pending === true;
}

export function changeLayers(
  walkthroughId: string,
  change: (layers: AnnotationLayerState) => AnnotationLayerState,
) {
  const entry = entryFor(walkthroughId);
  // Another tab may have written a moment ago: change that list, not an older one.
  takeOtherTab(walkthroughId);
  const next = normalizeLayerState(change(entry.snapshot.layers));
  setSnapshot(walkthroughId, { layers: next, pending: true });
  announceLocalRowAdded();
  scheduleSave(walkthroughId);
}

export function setActiveLayer(walkthroughId: string, layerId: string) {
  writeStorage(activeKey(walkthroughId), layerId);
  takeOtherTab(walkthroughId);
  setSnapshot(walkthroughId, { activeLayerId: layerId });
}

export function getLayersSnapshot(walkthroughId: string): LayersSnapshot {
  return entryFor(walkthroughId).snapshot;
}

export function subscribeLayers(walkthroughId: string, listener: () => void) {
  let set = listeners.get(walkthroughId);
  if (!set) listeners.set(walkthroughId, (set = new Set()));
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

/** The walkthrough's layers; the one default layer when `enabled` is false. */
export function useLayers(walkthroughId: string, enabled: boolean): LayersSnapshot {
  useEffect(() => {
    if (enabled && walkthroughId) startLayers(walkthroughId);
  }, [enabled, walkthroughId]);
  return useSyncExternalStore(
    (listener) => (enabled ? subscribeLayers(walkthroughId, listener) : () => undefined),
    () => (enabled ? getLayersSnapshot(walkthroughId) : EMPTY),
    () => EMPTY,
  );
}

export function resetLayersStore() {
  for (const entry of entries.values()) if (entry.timer) clearTimeout(entry.timer);
  entries.clear();
  listeners.clear();
}
