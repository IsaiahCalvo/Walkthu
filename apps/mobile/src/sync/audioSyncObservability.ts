export type MobileAudioSyncStage = "authorization" | "finalization" | "upload";

export type MobileAudioSyncCause =
  | "network"
  | "server_rejected"
  | "timeout"
  | "unexpected";

export function emitMobileAudioSyncFailure(input: {
  stage: MobileAudioSyncStage;
  cause: MobileAudioSyncCause;
}) {
  console.warn("[audio.sync.failed]", {
    stage: input.stage,
    cause: input.cause,
  });
}
