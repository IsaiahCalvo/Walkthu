"use client";

export type WalkthroughStats = {
  floors: number;
  /** Every page of those plans. Left out when it can't be counted. */
  pages?: number;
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

// Each change is kept with the time it happened. Home's list is read from the
// server at a known time, so only changes after that are added on top; the
// server already counts the earlier ones (Walkthu #347: counts doubled when
// Home was read again after a walk was edited).
const STORAGE_KEY = "walkthrough.homeStatDeltas.v2";
const OLD_STORAGE_KEY = "walkthrough.homeStatDeltas.v1";
const MAX_EVENTS_PER_WALKTHROUGH = 500;

type TimedStatEvent = WalkthroughStatEvent & { at: number };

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

function readTimedDeltas(): Record<string, TimedStatEvent[]> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, TimedStatEvent[]> = {};
    for (const [id, events] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(events)) continue;
      out[id] = events.filter(
        (event): event is TimedStatEvent =>
          !!event && typeof event === "object" && Number.isFinite((event as TimedStatEvent).at),
      );
    }
    return out;
  } catch {
    return {};
  }
}

function sumDeltas(events: TimedStatEvent[], afterMs: number): WalkthroughStatEvent | undefined {
  let total: WalkthroughStatEvent | undefined;
  for (const event of events) {
    if (event.at <= afterMs) continue;
    total = {
      nodesDelta: (total?.nodesDelta ?? 0) + (event.nodesDelta ?? 0),
      notesDelta: (total?.notesDelta ?? 0) + (event.notesDelta ?? 0),
      photosDelta: (total?.photosDelta ?? 0) + (event.photosDelta ?? 0),
      audioMsDelta: (total?.audioMsDelta ?? 0) + (event.audioMsDelta ?? 0),
    };
  }
  return total;
}

/** Changes made after `afterMs` (epoch ms), summed per walkthrough. */
export function readWalkthroughStatDeltas(afterMs = 0): Record<string, WalkthroughStatEvent> {
  const out: Record<string, WalkthroughStatEvent> = {};
  for (const [id, events] of Object.entries(readTimedDeltas())) {
    const total = sumDeltas(events, afterMs);
    if (total) out[id] = total;
  }
  return out;
}

/**
 * Takes the changes Home has not seen yet. `serverReadAtMs` is when Home's
 * list was read from the server; changes before it are already counted.
 */
export function consumeWalkthroughStatDeltas(
  serverReadAtMs = 0,
): Record<string, WalkthroughStatEvent> {
  const deltas = readWalkthroughStatDeltas(serverReadAtMs);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(OLD_STORAGE_KEY);
    } catch {
      // Best-effort only.
    }
  }
  return deltas;
}

export function recordWalkthroughStatDelta(
  walkthroughId: string,
  delta: WalkthroughStatEvent,
  atMs = Date.now(),
) {
  if (typeof window === "undefined") return;
  const all = readTimedDeltas();
  const events = [...(all[walkthroughId] ?? []), { ...delta, at: atMs }];
  all[walkthroughId] = events.slice(-MAX_EVENTS_PER_WALKTHROUGH);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Best-effort only. The mounted home page still updates through events.
  }
}
