import { walkthroughStoragePath } from "@walkthrough/shared";
import { UNSUPPORTED_FILE } from "@/lib/plan-file-words";
import type { FloorAssetFormat, FloorAssetKind } from "@walkthrough/shared";

export type FloorUpload = {
  file: File;
  ownerId: string;
  walkthroughId: string;
  assetId: string;
  kind: FloorAssetKind;
  version?: number;
};

export function floorAssetFormatForFile(file: File): FloorAssetFormat {
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();

  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (mime === "image/png" || name.endsWith(".png")) return "png";
  if (mime === "image/jpeg" || name.endsWith(".jpg") || name.endsWith(".jpeg")) {
    return "jpeg";
  }
  if (mime === "image/webp" || name.endsWith(".webp")) return "webp";
  if (mime === "image/heic" || mime === "image/heif" || name.endsWith(".heic")) {
    return "heic";
  }

  throw new RangeError(
    UNSUPPORTED_FILE,
  );
}

/**
 * The plan's file name as it sits in Storage: letters, digits, dots, dashes
 * and underscores only. A name with spaces would be stored as `%20`, and when
 * Storage makes the upload link it test-writes the object under the plain
 * name; the database's `canonicalize_floor_asset_storage_path` trigger then
 * rewrites the new floor asset as the signed-in person, which the upload
 * guard refuses while the walkthrough is still being made (KAL-772). The
 * person's real file name is kept separately as the original file name.
 */
export function storageFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  const ending = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  const stem = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 120);
  const safeStem = stem || "plan";
  return ending ? `${safeStem}.${ending}` : safeStem;
}

export function storagePathForFloorUpload(input: FloorUpload) {
  return walkthroughStoragePath({
    ownerId: input.ownerId,
    walkthroughId: input.walkthroughId,
    kind: input.kind,
    fileId: input.assetId,
    version: input.version ?? 1,
    filename: storageFileName(input.file.name),
  });
}

export function isRenderableFloorImage(format: FloorAssetFormat) {
  return format === "png" || format === "jpeg" || format === "webp" || format === "heic";
}
