import { walkthroughStoragePath } from "@walkthrough/shared";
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
    "Unsupported format — try PDF, PNG, JPG, or HEIC.",
  );
}

export function storagePathForFloorUpload(input: FloorUpload) {
  return walkthroughStoragePath({
    ownerId: input.ownerId,
    walkthroughId: input.walkthroughId,
    kind: input.kind,
    fileId: input.assetId,
    version: input.version ?? 1,
    filename: input.file.name,
  });
}

export function isRenderableFloorImage(format: FloorAssetFormat) {
  return format === "png" || format === "jpeg" || format === "webp" || format === "heic";
}
