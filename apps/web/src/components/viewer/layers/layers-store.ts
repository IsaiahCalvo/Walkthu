"use client";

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
import {
  loadAnnotationLayersAction,
  saveAnnotationLayersAction,
} from "@/lib/device-walkthrough/layer-saves";

// One layer list per walkthrough (Nightly, flag "layers"). A change shows at
// once and is kept in this browser until the server has it, so layers work
// offline and sync when the connection comes back. Two windows that both
// change layers: the later save wins, as Survey's shared layer list does.

export type LayersSnapshot = {
  layers: AnnotationLayerState;
  activeLayerId: string;
  /** True while a change waits for the server. */
  pending: boolean;
};

type Entry = {
  snapshot: LayersSnapshot;
  revision: number;
  started: boolean;
  saving: boolean;
  timer: ReturnType<typeof setTimeout> | null;
};

const SAVE_DELAY_MS = 400;
const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
const EMPTY: LayersSnapshot = { layers: DEFAULT_LAYER_STATE, activeLayerId: DEFAULT_LAYER_ID, pending: false };

const cacheKey = (walkthroughId: string) => `walkthru:layers:${walkthroughId}`;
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

function readCache(walkthroughId: string): { layers: AnnotationLayerState; revision: number; pending: boolean } | null {
  const raw = readStorage(cacheKey(walkthroughId));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { layers?: unknown; revision?: unknown; pending?: unknown };
    const revision = typeof value.revision === "number" && Number.isSafeInteger(value.revision) ? value.revision : 0;
    return { layers: normalizeLayerState(value.layers), revision, pending: value.pending === true };
  } catch {
    return null;
  }
}

function entryFor(walkthroughId: string): Entry {
  let entry = entries.get(walkthroughId);
  if (!entry) {
    const cached = typeof window === "undefined" ? null : readCache(walkthroughId);
    const layers = cached?.layers ?? DEFAULT_LAYER_STATE;
    const storedActive = typeof window === "undefined" ? null : readStorage(activeKey(walkthroughId));
    entry = {
      snapshot: {
        layers,
        activeLayerId: resolveActiveLayerId(layers, storedActive),
        pending: cached?.pending ?? false,
      },
      revision: cached?.revision ?? 0,
      started: false,
      saving: false,
      timer: null,
    };
    entries.set(walkthroughId, entry);
  }
  return entry;
}

function emit(walkthroughId: string) {
  for (const listener of listeners.get(walkthroughId) ?? []) listener();
}

function setSnapshot(walkthroughId: string, patch: Partial<LayersSnapshot>, revision?: number) {
  const entry = entryFor(walkthroughId);
  const layers = patch.layers ?? entry.snapshot.layers;
  entry.snapshot = {
    ...entry.snapshot,
    ...patch,
    layers,
    activeLayerId: resolveActiveLayerId(layers, patch.activeLayerId ?? entry.snapshot.activeLayerId),
  };
  if (revision !== undefined) entry.revision = revision;
  writeStorage(
    cacheKey(walkthroughId),
    JSON.stringify({ layers, revision: entry.revision, pending: entry.snapshot.pending }),
  );
  emit(walkthroughId);
}

async function save(walkthroughId: string, retried = false): Promise<void> {
  const entry = entryFor(walkthroughId);
  if (entry.saving || !entry.snapshot.pending) return;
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
  const changedSince = entry.snapshot.layers !== sent;
  if (result.ok) {
    setSnapshot(walkthroughId, { pending: changedSince }, result.revision);
    if (changedSince) void save(walkthroughId);
    return;
  }
  if ("conflict" in result) {
    // Another window saved first: keep this window's list over it.
    // A second conflict in a row: take the server's list.
    if (retried) {
      setSnapshot(walkthroughId, { layers: result.layers, pending: false }, result.revision);
      return;
    }
    entry.revision = result.revision;
    void save(walkthroughId, true);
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
  let result: Awaited<ReturnType<typeof loadAnnotationLayersAction>> | null = null;
  try {
    result = await loadAnnotationLayersAction({ walkthroughId });
  } catch {
    result = null;
  }
  if (!result?.ok) return;
  const entry = entryFor(walkthroughId);
  if (entry.snapshot.pending && !dropPending) {
    entry.revision = result.revision;
    void save(walkthroughId);
    return;
  }
  setSnapshot(walkthroughId, { layers: result.layers, pending: false }, result.revision);
}

/** Loads the walkthrough's layers once, and sends unsaved changes when back online. */
export function startLayers(walkthroughId: string) {
  const entry = entryFor(walkthroughId);
  if (entry.started) return;
  entry.started = true;
  void refresh(walkthroughId);
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    for (const [walkthroughId, entry] of entries) {
      if (entry.started && entry.snapshot.pending) void save(walkthroughId);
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
  const next = normalizeLayerState(change(entry.snapshot.layers));
  setSnapshot(walkthroughId, { layers: next, pending: true });
  announceLocalRowAdded();
  scheduleSave(walkthroughId);
}

export function setActiveLayer(walkthroughId: string, layerId: string) {
  writeStorage(activeKey(walkthroughId), layerId);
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
