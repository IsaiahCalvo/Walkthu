// Phase 5 Plan 02 — pure helper for the playback timeline.
//
// Given a playhead time (ms) and a list of audio_ranges rows, returns the
// active range or null. Edge cases per Plan 02:
//   - empty list → null.
//   - ranges with `end_ms === null` (open-ended, recording still rolling) →
//     match if `start_ms <= playhead`.
//   - overlapping ranges → return the one with the EARLIEST `start_ms` (so
//     the popup chip + playback highlight stay stable when the user marks
//     two ranges around the same moment).
//   - inclusive at `start_ms`, EXCLUSIVE at `end_ms` so adjacent
//     `[0, 1000]` + `[1000, 2000]` ranges don't both match at t=1000.

import type { AudioRangeRecord } from "@/lib/walkthroughs";

export function findActiveRangeAt(
  playheadMs: number,
  ranges: ReadonlyArray<AudioRangeRecord>,
): AudioRangeRecord | null {
  if (!Number.isFinite(playheadMs) || playheadMs < 0) return null;
  if (ranges.length === 0) return null;

  let best: AudioRangeRecord | null = null;
  for (const r of ranges) {
    const inRange =
      playheadMs >= r.start_ms &&
      (r.end_ms === null || playheadMs < r.end_ms);
    if (!inRange) continue;
    if (best === null || r.start_ms < best.start_ms) {
      best = r;
    }
  }
  return best;
}
