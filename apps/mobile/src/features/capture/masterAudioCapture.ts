import { createUuid } from "@/lib/ids";
import { createAudioRecording } from "@/storage/localDatabase";
import { copyIntoWalkthroughAudio } from "@/storage/walkthroughFiles";

export async function persistMasterAudioCapture(input: {
  ownerId: string;
  walkthroughId: string;
  sourceUri: string;
  durationMs: number;
  startedAt: string;
  endedAt: string;
}): Promise<{ recordingId: string; localPath: string }> {
  const recordingId = createUuid();
  const file = await copyIntoWalkthroughAudio({
    walkthroughId: input.walkthroughId,
    recordingId,
    sourceUri: input.sourceUri,
  });
  const storagePath = `${input.ownerId}/walkthroughs/${input.walkthroughId}/recordings/${recordingId}.m4a`;

  await createAudioRecording({
    id: recordingId,
    ownerId: input.ownerId,
    walkthroughId: input.walkthroughId,
    localPath: file.localPath,
    storagePath,
    durationMs: input.durationMs,
    fileSizeBytes: file.fileSizeBytes,
    contentType: file.contentType,
    startedAt: input.startedAt,
    endedAt: input.endedAt,
  });

  return { recordingId, localPath: file.localPath };
}
