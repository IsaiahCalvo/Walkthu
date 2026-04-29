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
