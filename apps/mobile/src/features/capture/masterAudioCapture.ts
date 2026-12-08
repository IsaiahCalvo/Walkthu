import { sanitizeOutboxErrorMessage } from "@walkthrough/shared";
import { createUuid } from "@/lib/ids";
import {
  beginAudioCaptureIntent,
  finalizeAudioCaptureIntent,
  listAudioCaptureIntents,
  markAudioCaptureIntentUnfinished,
  recordAudioCaptureIntentFailure,
} from "@/storage/localDatabase";
import {
  copyIntoWalkthroughAudio,
  inspectWalkthroughAudioFile,
  walkthroughAudioLocalPath,
} from "@/storage/walkthroughFiles";
import {
  inspectMp4Layout,
  measureAudioFileDurationMs,
  type Mp4Layout,
} from "./audioFileDuration";
import { noteUnfinishedTake, UNFINISHED_TAKE_MARK } from "./unfinishedTakes";

const activeRecordingIds = new Set<string>();

export function markActiveRecordingId(recordingId: string) {
  activeRecordingIds.add(recordingId);
}

export function clearActiveRecordingId(recordingId: string) {
  activeRecordingIds.delete(recordingId);
}

export function isActiveRecordingId(recordingId: string) {
  return activeRecordingIds.has(recordingId);
}

class MasterAudioCapturePersistenceError extends Error {
  readonly recoveryPending: boolean;

  constructor(error: unknown, recoveryPending: boolean) {
    super(error instanceof Error ? error.message : "Master audio save failed.");
    this.name = "MasterAudioCapturePersistenceError";
    this.recoveryPending = recoveryPending;
  }
}

export function masterAudioCaptureFailureCopy(error: unknown) {
  if (
    error instanceof MasterAudioCapturePersistenceError &&
    error.recoveryPending
  ) {
    return {
      status: "Master audio recovery pending.",
      alert: "Master audio is saved for recovery but is not queued yet.",
    };
  }
  return {
    status: "Master audio save failed.",
    alert: "Master audio could not be saved or queued. Please record it again.",
  };
}

export async function journalProvisionalMasterAudioCapture(input: {
  recordingId: string;
  ownerId: string;
  walkthroughId: string;
  sourceUri: string;
  durationMs: number;
  startedAt: string;
  endedAt: string;
  canCommit?: () => boolean;
}) {
  const localPath = await walkthroughAudioLocalPath({
    walkthroughId: input.walkthroughId,
    recordingId: input.recordingId,
  });
  if (input.canCommit && !input.canCommit()) {
    return null;
  }
  const storagePath = `${input.ownerId}/walkthroughs/${input.walkthroughId}/recording-uploads/${input.recordingId}.m4a`;

  await beginAudioCaptureIntent({
    id: input.recordingId,
    ownerId: input.ownerId,
    walkthroughId: input.walkthroughId,
    sourcePath: input.sourceUri,
    localPath,
    storagePath,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    startedAt: input.startedAt,
    endedAt: input.endedAt,
  });

  return { recordingId: input.recordingId, localPath, storagePath };
}

export async function persistMasterAudioCapture(input: {
  recordingId?: string;
  ownerId: string;
  walkthroughId: string;
  sourceUri: string;
  durationMs: number;
  startedAt: string;
  endedAt: string;
}): Promise<{ recordingId: string; localPath: string }> {
  const recordingId = input.recordingId ?? createUuid();
  const localPath = await walkthroughAudioLocalPath({
    walkthroughId: input.walkthroughId,
    recordingId,
  });
  const storagePath = `${input.ownerId}/walkthroughs/${input.walkthroughId}/recording-uploads/${recordingId}.m4a`;

  let recoveryPending = false;
  try {
    await beginAudioCaptureIntent({
      id: recordingId,
      ownerId: input.ownerId,
      walkthroughId: input.walkthroughId,
      sourcePath: input.sourceUri,
      localPath,
      storagePath,
      durationMs: input.durationMs,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
    });
    const file = await copyIntoWalkthroughAudio({
      walkthroughId: input.walkthroughId,
      recordingId,
      sourceUri: input.sourceUri,
    });
    recoveryPending = true;
    await finalizeAudioCaptureIntent({
      id: recordingId,
      fileSizeBytes: file.fileSizeBytes,
      contentType: file.contentType,
    });

    return { recordingId, localPath: file.localPath };
  } catch (error) {
    throw new MasterAudioCapturePersistenceError(error, recoveryPending);
  }
}

export async function recoverMasterAudioCaptureIntents(
  ownerId: string,
  options?: {
    measureDurationMs?: (localPath: string) => Promise<number | null>;
    inspectLayout?: (localPath: string) => Promise<Mp4Layout>;
  },
) {
  const intents = await listAudioCaptureIntents(ownerId);
  let recovered = 0;
  let failed = 0;
  const measureDuration = options?.measureDurationMs ?? measureAudioFileDurationMs;
  const inspectLayout = options?.inspectLayout ?? inspectMp4Layout;

  for (const intent of intents) {
    if (intent.owner_id !== ownerId) continue;
    if (isActiveRecordingId(intent.id)) continue;
    // Set aside on an earlier open: it has no playable sound (#939).
    if (intent.last_error_message === UNFINISHED_TAKE_MARK) continue;
    try {
      const existing = await inspectWalkthroughAudioFile(intent.local_path);
      const file =
        existing ??
        (await copyIntoWalkthroughAudio({
          walkthroughId: intent.walkthrough_id,
          recordingId: intent.id,
          sourceUri: intent.source_path,
        }));
      let measuredMs: number | null = null;
      try {
        measuredMs = await measureDuration(file.localPath);
      } catch {
        measuredMs = null;
      }
      const playable =
        measuredMs !== null && Number.isFinite(measuredMs) && measuredMs > 0;
      // No length could be read: if the file is an MP4 without its index,
      // the app was killed mid-take and nothing can play it as it is. Never
      // upload it; set it aside (record and file kept) and tell the person
      // (Walkthu #939).
      if (!playable) {
        let layout: Mp4Layout = "unknown";
        try {
          layout = await inspectLayout(file.localPath);
        } catch {
          layout = "unknown";
        }
        if (layout === "unfinished") {
          await markAudioCaptureIntentUnfinished(intent.id);
          noteUnfinishedTake();
          failed += 1;
          continue;
        }
      }
      if (playable && measuredMs !== null) {
        const roundedMeasuredMs = Math.round(measuredMs);
        if (roundedMeasuredMs !== intent.duration_ms) {
          const startedAtMs = Date.parse(intent.started_at);
          const endedAt = Number.isFinite(startedAtMs)
            ? new Date(startedAtMs + roundedMeasuredMs).toISOString()
            : intent.ended_at;
          await beginAudioCaptureIntent({
            id: intent.id,
            ownerId: intent.owner_id,
            walkthroughId: intent.walkthrough_id,
            sourcePath: intent.source_path,
            localPath: intent.local_path,
            storagePath: intent.storage_path,
            durationMs: roundedMeasuredMs,
            startedAt: intent.started_at,
            endedAt,
          });
        }
      }
      await finalizeAudioCaptureIntent({
        id: intent.id,
        fileSizeBytes: file.fileSizeBytes,
        contentType: file.contentType,
      });
      recovered += 1;
    } catch (error) {
      await recordAudioCaptureIntentFailure(
        intent.id,
        sanitizeOutboxErrorMessage(error),
      );
      failed += 1;
    }
  }

  return { recovered, failed };
}
