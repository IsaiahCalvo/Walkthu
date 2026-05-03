"use client";

export type WalkthroughStats = {
  floors: number;
  nodes: number;
  notes: number;
  photos: number;
  audioMs: number;
  fileFormat: string | null;
};

export type WalkthroughStatEvent = {
  nodesDelta?: number;
  notesDelta?: number;
  photosDelta?: number;
  audioMsDelta?: number;
};

const STORAGE_KEY = "walkthrough.homeStatDeltas.v1";

function clampCount(value: number) {
  return Math.max(0, value);
}

export function applyWalkthroughStatEvent(
  stats: WalkthroughStats,
  event: WalkthroughStatEvent,
): WalkthroughStats {
  return {
    ...stats,
    nodes: clampCount(stats.nodes + (event.nodesDelta ?? 0)),
    notes: clampCount(stats.notes + (event.notesDelta ?? 0)),
    photos: clampCount(stats.photos + (event.photosDelta ?? 0)),
    audioMs: clampCount(stats.audioMs + (event.audioMsDelta ?? 0)),
  };
}

export function applyWalkthroughStatDeltas(
  stats: WalkthroughStats,
  deltas: WalkthroughStatEvent | undefined,
): WalkthroughStats {
  return deltas ? applyWalkthroughStatEvent(stats, deltas) : stats;
}

export function readWalkthroughStatDeltas(): Record<string, WalkthroughStatEvent> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, WalkthroughStatEvent>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function consumeWalkthroughStatDeltas(): Record<string, WalkthroughStatEvent> {
  const deltas = readWalkthroughStatDeltas();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Best-effort only.
    }
  }
  return deltas;
}

export function recordWalkthroughStatDelta(
  walkthroughId: string,
  delta: WalkthroughStatEvent,
) {
  if (typeof window === "undefined") return;
  const all = readWalkthroughStatDeltas();
  const current = all[walkthroughId] ?? {};
  all[walkthroughId] = {
    nodesDelta: (current.nodesDelta ?? 0) + (delta.nodesDelta ?? 0),
    notesDelta: (current.notesDelta ?? 0) + (delta.notesDelta ?? 0),
    photosDelta: (current.photosDelta ?? 0) + (delta.photosDelta ?? 0),
    audioMsDelta: (current.audioMsDelta ?? 0) + (delta.audioMsDelta ?? 0),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Best-effort only. The mounted home page still updates through events.
  }
}
