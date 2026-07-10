import type { LocalAudioRecording } from "@/storage/localDatabase";

export function audioSyncMessage(
  recording: Pick<LocalAudioRecording, "upload_state"> | null,
) {
  switch (recording?.upload_state) {
    case "pending":
      return "Master audio queued.";
    case "retrying":
      return "Master audio queued for retry.";
    case "dead_letter":
      return "Master audio needs attention before it can sync.";
    case "attached":
      return "Master audio synced.";
    default:
      return "Master audio status unavailable.";
  }
}
