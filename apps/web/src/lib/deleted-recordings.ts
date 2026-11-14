import {
  isRecordingDeletionMode,
  type RecordingDeletionMode,
} from "@walkthrough/shared";

export type DeletedRecording = {
  recordingId: string;
  startedAt: string | null;
  durationMs: number | null;
  deletedAt: string;
  mode: RecordingDeletionMode;
  /** When undo stops being possible. */
  restorableUntil: string;
  /** False once the 30 days are up or the purge has started. */
  restorable: boolean;
};

type DeletedRecordingRow = {
  recording_id: string;
  started_at: string | null;
  duration_ms: number | null;
  deleted_at: string;
  deletion_mode: string;
  restorable_until: string;
  restorable: boolean;
};

export function mapDeletedRecordings(data: unknown): DeletedRecording[] {
  const rows = Array.isArray(data) ? (data as DeletedRecordingRow[]) : [];
  return rows.flatMap((row) =>
    isRecordingDeletionMode(row.deletion_mode)
      ? [
          {
            recordingId: row.recording_id,
            startedAt: row.started_at,
            durationMs: row.duration_ms,
            deletedAt: row.deleted_at,
            mode: row.deletion_mode,
            restorableUntil: row.restorable_until,
            restorable: row.restorable === true,
          },
        ]
      : [],
  );
}
