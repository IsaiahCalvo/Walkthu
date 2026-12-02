/**
 * Fired on window when a recording kept on this device has uploaded and its
 * local copy is gone. The record button clears its "saved on this device"
 * note then (#598). Kept apart from pending-recordings so screens can listen
 * without loading the store.
 */
export const PENDING_RECORDING_UPLOADED_EVENT = "walkthrough:pending-recording-uploaded";

export type PendingRecordingUploadedDetail = { recordingId: string };

export function announcePendingRecordingUploaded(recordingId: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<PendingRecordingUploadedDetail>(PENDING_RECORDING_UPLOADED_EVENT, {
      detail: { recordingId },
    }),
  );
}
