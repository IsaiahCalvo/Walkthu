"use server";

import { requireUser } from "@/lib/auth";
import {
  mapDeletedRecordings,
  type DeletedRecording,
} from "@/lib/deleted-recordings";
import {
  OBSERVABILITY_EVENTS,
  emitObservabilityEvent,
} from "@/lib/observability";
import type { AudioRecordingRecord } from "@/lib/walkthroughs";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";

// KAL-387: the "Recently deleted" list and undo for recording deletes. The
// delete itself lives in audio-actions (deleteWalkthroughRecordingAction).
// Import the DeletedRecording type from @/lib/deleted-recordings: a
// "use server" file may only export async functions, and a re-exported type
// is emitted as a value reference that throws at module load.

export type ListDeletedRecordingsResult =
  | { ok: true; recordings: DeletedRecording[] }
  | { ok: false; reason: string };

export async function listDeletedWalkthroughRecordingsAction(input: {
  walkthroughId: string;
}): Promise<ListDeletedRecordingsResult> {
  const user = await requireUser();
  if (!input.walkthroughId) {
    return { ok: false, reason: "Missing walkthrough reference." };
  }
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "read",
  });
  if (!access) return { ok: false, reason: "Could not load deleted recordings." };
  // The function is server-only (not callable by signed-in users directly),
  // so the read check above is the gate.
  const { data, error } = await createSupabaseAdminClient().rpc(
    "list_walkthrough_deleted_recordings",
    { p_walkthrough_id: input.walkthroughId },
  );
  if (error) {
    return { ok: false, reason: "Could not load deleted recordings." };
  }
  return { ok: true, recordings: mapDeletedRecordings(data) };
}

export type RestoreRecordingResult =
  // The row, for a walk that was opened while the recording was deleted.
  | { ok: true; recording: AudioRecordingRecord | null }
  | { ok: false; reason: string };

const NOT_RESTORABLE = "This recording can no longer be restored.";

export async function restoreWalkthroughRecordingAction(input: {
  walkthroughId: string;
  recordingId: string;
}): Promise<RestoreRecordingResult> {
  const user = await requireUser();
  if (!input.walkthroughId || !input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: NOT_RESTORABLE };

  const admin = createSupabaseAdminClient();
  const { data: restored, error } = await admin.rpc(
    "restore_audio_recording_deletion",
    {
      p_recording_id: input.recordingId,
      p_actor_id: user.id,
      p_walkthrough_id: input.walkthroughId,
    },
  );
  if (error || restored !== true) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.audioRecordingRestoreFailed,
      severity: error ? "error" : "warn",
      message: "Could not restore walkthrough recording.",
      context: {
        userId: user.id,
        workflowId: input.recordingId,
        walkthroughId: input.walkthroughId,
      },
      metadata: { reason: error ? "restore_failed" : "not_restorable" },
      error,
    });
    return { ok: false, reason: NOT_RESTORABLE };
  }

  emitObservabilityEvent({
    name: OBSERVABILITY_EVENTS.audioRecordingRestored,
    severity: "info",
    message: "Restored walkthrough recording.",
    context: {
      userId: user.id,
      workflowId: input.recordingId,
      walkthroughId: input.walkthroughId,
    },
  });
  const { data: recording } = await supabase
    .from("audio_recordings")
    .select("id,duration_ms,storage_path,started_at,ended_at,paused_at,paused_duration_ms")
    .eq("id", input.recordingId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  return { ok: true, recording: recording ?? null };
}
