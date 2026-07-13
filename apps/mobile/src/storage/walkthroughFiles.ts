import * as FileSystem from "expo-file-system/legacy";
import { walkthroughLocalLayout } from "@walkthrough/shared";

export async function ensureWalkthroughFolders(walkthroughId: string) {
  const layout = walkthroughLocalLayout(walkthroughId);
  const root = FileSystem.documentDirectory ?? "";

  const folders = [
    layout.root,
    layout.floorplans,
    layout.photos,
    layout.videos,
    "walkthroughs/" + walkthroughId + "/audio",
    layout.transcripts,
    layout.annotations,
  ];

  for (const folder of folders) {
    await FileSystem.makeDirectoryAsync(root + folder, { intermediates: true });
  }

  return {
    layout,
    absolute: {
      root: root + layout.root,
      manifest: root + layout.manifest,
      floorplans: root + layout.floorplans,
      photos: root + layout.photos,
      videos: root + layout.videos,
      masterAudio: root + layout.masterAudio,
      transcripts: root + layout.transcripts,
      annotations: root + layout.annotations,
    },
  };
}

export async function writeWalkthroughManifest(
  walkthroughId: string,
  payload: unknown,
) {
  const { absolute } = await ensureWalkthroughFolders(walkthroughId);
  await FileSystem.writeAsStringAsync(
    absolute.manifest,
    JSON.stringify(payload, null, 2),
  );
}

export async function copyIntoWalkthroughMedia(input: {
  walkthroughId: string;
  sourceUri: string;
  kind: "photo" | "video";
  filename: string;
}) {
  const { absolute } = await ensureWalkthroughFolders(input.walkthroughId);
  const target =
    input.kind === "photo"
      ? `${absolute.photos}/${input.filename}`
      : `${absolute.videos}/${input.filename}`;

  await FileSystem.copyAsync({ from: input.sourceUri, to: target });
  return target;
}

export async function copyIntoWalkthroughAudio(input: {
  walkthroughId: string;
  recordingId: string;
  sourceUri: string;
}) {
  const target = await walkthroughAudioLocalPath(input);
  const staging = `${target}.staging`;

  await FileSystem.deleteAsync(staging, { idempotent: true });
  try {
    await FileSystem.copyAsync({ from: input.sourceUri, to: staging });
    const stagedFile = await inspectWalkthroughAudioFile(staging);
    if (!stagedFile) {
      throw new Error("Recorded audio file is empty or unavailable.");
    }

    // A same-directory move publishes the completed copy without exposing a
    // partially written final path to crash recovery.
    await FileSystem.moveAsync({ from: staging, to: target });
    const file = await inspectWalkthroughAudioFile(target);
    if (!file) {
      throw new Error("Recorded audio file could not be published.");
    }

    return file;
  } catch (error) {
    await FileSystem.deleteAsync(staging, { idempotent: true }).catch(
      () => undefined,
    );
    throw error;
  }
}

export async function walkthroughAudioLocalPath(input: {
  walkthroughId: string;
  recordingId: string;
}) {
  const { absolute } = await ensureWalkthroughFolders(input.walkthroughId);
  const filename = `${encodeURIComponent(input.recordingId).replaceAll("%2F", "-")}.m4a`;
  return `${absolute.root}/audio/${filename}`;
}

export async function inspectWalkthroughAudioFile(localPath: string) {
  const file = await FileSystem.getInfoAsync(localPath);
  if (!file.exists || file.isDirectory || file.size <= 0) return null;

  return {
    localPath,
    fileSizeBytes: file.size,
    contentType: "audio/mp4" as const,
  };
}
