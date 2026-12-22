/**
 * The most one stored file can hold. The database's free plan takes nothing
 * bigger, so every upload path stops here with a plain message (KAL-980).
 */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/**
 * How finely a walk's sound is recorded. One stored file holds about 1 hour 45
 * minutes at Standard and 50 minutes at High. Don't lower Standard to fit more:
 * at 40 kbps more words came out wrong in noise than at 64 (KAL-980).
 */
export const RECORDING_BITS_PER_SECOND = {
  low: 32_000,
  std: 64_000,
  high: 128_000,
} as const;

/** Say so this long before a recording fills its file. */
export const RECORDING_ROOM_WARNING_MS = 10 * 60 * 1000;
// Ends a take a little early: the last chunk still has to fit.
const RECORDING_FULL_BYTES = MAX_UPLOAD_BYTES - 512 * 1024;

/** Whether a take of this size still has room in one stored file. */
export function recordingRoom(bytes: number, bitsPerSecond: number): "ok" | "nearly-full" | "full" {
  if (bytes >= RECORDING_FULL_BYTES) return "full";
  const leftMs = ((RECORDING_FULL_BYTES - bytes) * 8 * 1000) / bitsPerSecond;
  return leftMs <= RECORDING_ROOM_WARNING_MS ? "nearly-full" : "ok";
}
