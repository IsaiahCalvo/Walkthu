/**
 * The two ways to delete a recording (KAL-387). Either one can be undone for
 * RECORDING_RESTORE_WINDOW_DAYS days.
 * - audio_only: hide the audio; keep the transcript, summary and action items.
 * - audio_and_derived: hide the audio and everything made from it.
 * Notes, photos and videos are never deleted with a recording.
 */
export const RECORDING_DELETION_MODES = ["audio_only", "audio_and_derived"] as const;
export type RecordingDeletionMode = (typeof RECORDING_DELETION_MODES)[number];

export const RECORDING_RESTORE_WINDOW_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function isRecordingDeletionMode(value: unknown): value is RecordingDeletionMode {
  return (
    typeof value === "string" &&
    (RECORDING_DELETION_MODES as readonly string[]).includes(value)
  );
}

/**
 * Plain countdown text for an undo deadline, e.g. "29 days left to undo".
 * Returns null once the deadline has passed.
 */
export function formatRestoreTimeLeft(
  restorableUntil: string | Date,
  now: Date = new Date(),
): string | null {
  const until = typeof restorableUntil === "string" ? new Date(restorableUntil) : restorableUntil;
  const leftMs = until.getTime() - now.getTime();
  if (!Number.isFinite(leftMs) || leftMs <= 0) return null;
  if (leftMs >= DAY_MS) {
    // To the nearest day: right after a delete the full 30 days are left.
    const days = Math.round(leftMs / DAY_MS);
    return `${days} ${days === 1 ? "day" : "days"} left to undo`;
  }
  const hours = Math.floor(leftMs / (60 * 60 * 1000));
  if (hours >= 1) return `${hours} ${hours === 1 ? "hour" : "hours"} left to undo`;
  const minutes = Math.max(1, Math.floor(leftMs / 60_000));
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"} left to undo`;
}
