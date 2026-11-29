// What Download PDF and Print need for a no-account file (KAL-666): the
// marks and the file's bytes, read from this browser's storage instead of
// the server.

import type { FloorExportAnnotationRecord } from "@/lib/pdf-export/assemble-floor-export";
import type { ConfirmedImportedPdfAnnotationEdit } from "@/lib/pdf-export/imported-edit-snapshot";
import type { DeviceWalkthrough } from "./model";
import { readDeviceWalkthrough, readDeviceWalkthroughBytes, type DeviceStoreEnv } from "./store";

export type DeviceExportSource = {
  annotations: FloorExportAnnotationRecord[];
  importedEdits: ConfirmedImportedPdfAnnotationEdit[];
  /** Raw PDF bytes already read from IndexedDB; avoids a blob: fetch round-trip. */
  sourceBytes: Uint8Array;
  /** A link to the file's bytes, good until `release` is called. */
  sourceUrl: string;
  release: () => void;
};

export function deviceExportAnnotations(file: DeviceWalkthrough): FloorExportAnnotationRecord[] {
  return file.annotations
    .filter((mark) => mark.deletedAt === null && mark.floorId === file.floorId)
    .map((mark) => ({
      id: mark.id,
      walkthroughId: file.id,
      floorId: file.floorId,
      pageIndex: mark.pageIndex,
      kind: mark.kind,
      stroke: mark.stroke,
      revision: mark.revision,
    }));
}

export function deviceExportImportedEdits(file: DeviceWalkthrough): ConfirmedImportedPdfAnnotationEdit[] {
  return (file.importedEdits ?? []).map((edit) => ({ walkthroughId: file.id, ...edit }));
}

export async function readDeviceExportSource(
  walkthroughId: string,
  env?: DeviceStoreEnv,
): Promise<DeviceExportSource | null> {
  const [file, bytes] = await Promise.all([
    readDeviceWalkthrough(walkthroughId, env),
    readDeviceWalkthroughBytes(walkthroughId, env),
  ]);
  if (!file || !bytes) return null;
  const sourceBytes = new Uint8Array(bytes);
  const sourceUrl = URL.createObjectURL(new Blob([sourceBytes], { type: "application/pdf" }));
  return {
    annotations: deviceExportAnnotations(file),
    importedEdits: deviceExportImportedEdits(file),
    sourceBytes,
    sourceUrl,
    release: () => URL.revokeObjectURL(sourceUrl),
  };
}
