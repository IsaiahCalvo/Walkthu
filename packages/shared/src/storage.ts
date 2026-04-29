import type { FloorAssetKind, EntityId } from "./types";

export type LocalWalkthroughLayout = {
  root: string;
  manifest: string;
  floorplans: string;
  photos: string;
  videos: string;
  masterAudio: string;
  transcripts: string;
  annotations: string;
};

export function walkthroughLocalLayout(
  walkthroughId: EntityId,
): LocalWalkthroughLayout {
  const root = `walkthroughs/${walkthroughId}`;

  return {
    root,
    manifest: `${root}/walkthrough.json`,
    floorplans: `${root}/floorplans`,
    photos: `${root}/media/photos`,
    videos: `${root}/media/videos`,
    masterAudio: `${root}/audio/master.m4a`,
    transcripts: `${root}/transcripts`,
    annotations: `${root}/annotations`,
  };
}

type StoragePathInput = {
  ownerId: EntityId;
  walkthroughId: EntityId;
  kind: FloorAssetKind | "photo" | "video" | "audio" | "annotation";
  fileId: EntityId;
  version: number;
  filename: string;
};

export function walkthroughStoragePath(input: StoragePathInput): string {
  if (input.version < 1 || !Number.isInteger(input.version)) {
    throw new RangeError("Storage paths require a positive integer version");
  }

  return [
    encodePathPart(input.ownerId),
    encodePathPart(input.walkthroughId),
    encodePathPart(input.kind),
    encodePathPart(input.fileId),
    `v${input.version}`,
    encodePathPart(input.filename),
  ].join("/");
}

function encodePathPart(part: string) {
  return encodeURIComponent(part).replaceAll("%2F", "-");
}
