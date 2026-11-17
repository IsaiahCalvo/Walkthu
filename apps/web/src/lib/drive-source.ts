// Where a picked plan PDF came from in OneDrive, kept beside the File until
// the walkthrough exists and the floor can be linked to it ("Save back to
// OneDrive", KAL-730). No imports, so the home page can read it cheaply.

export type DriveSource = {
  driveId: string;
  itemId: string;
  name: string;
  eTag: string | null;
  cTag: string | null;
  webUrl: string | null;
};

const sources = new WeakMap<File, DriveSource>();

export function rememberDriveSource(file: File, source: DriveSource) {
  sources.set(file, source);
}

export function driveSourceOf(file: File): DriveSource | null {
  return sources.get(file) ?? null;
}
