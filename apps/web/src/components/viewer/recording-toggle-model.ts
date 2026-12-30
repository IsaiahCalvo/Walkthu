import type { MicLevel } from "./mic-level";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";

export function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const ss = seconds.toString().padStart(2, "0");
  if (hours > 0) {
    const mm = minutes.toString().padStart(2, "0");
    return `${hours}:${mm}:${ss}`;
  }
  return `${minutes}:${ss}`;
}

export function elapsedRecordingMs({
  startedAtMs,
  pausedAccumMs,
  pauseStartedAtMs,
  nowMs,
}: {
  startedAtMs: number | null;
  pausedAccumMs: number;
  pauseStartedAtMs: number | null;
  nowMs: number;
}) {
  if (startedAtMs === null) return 0;
  const wallElapsed = nowMs - startedAtMs;
  const pauseElapsed =
    pausedAccumMs + (pauseStartedAtMs !== null ? nowMs - pauseStartedAtMs : 0);
  return Math.max(0, wallElapsed - pauseElapsed);
}

export function displayedRecordingLevel({
  micLevel,
  isPaused,
}: {
  micLevel: MicLevel;
  isPaused: boolean;
}): MicLevel {
  return isPaused ? 0 : micLevel;
}

export function optimisticCompletedRecording({
  id,
  storagePath,
  startedAt,
  endedAt,
  durationMs,
}: {
  id: string;
  storagePath: string;
  startedAt: string;
  endedAt: string;
  durationMs: number | null;
}): AudioRecordingRecord {
  return {
    id,
    storage_path: storagePath,
    started_at: startedAt,
    ended_at: endedAt,
    duration_ms: durationMs,
    paused_at: null,
    // The DB row has the authoritative paused total; the optimistic record
    // only needs to be well-typed for immediate panel rendering.
    paused_duration_ms: 0,
  };
}
