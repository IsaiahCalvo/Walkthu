export const ICON_UPLOAD_ACCEPT =
  "image/png,image/jpeg,image/webp,image/svg+xml,image/avif,image/heic,image/heif,.heic,.heif";

const MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
};

export type TemplateIconUploadDetection = {
  extension: string;
  detectedType: string;
  isHeicFile: boolean;
};

export function detectTemplateIconUpload(file: Pick<File, "name" | "type">): TemplateIconUploadDetection {
  const extension = file.name.toLowerCase().match(/\.([^.]+)$/)?.[1] ?? "";
  const fromExtension = MIME_BY_EXTENSION[extension];
  const detectedType =
    file.type && file.type !== "application/octet-stream"
      ? file.type
      : (fromExtension ?? "");
  const isHeicFile =
    detectedType === "image/heic" ||
    detectedType === "image/heif" ||
    /\.(heic|heif)$/i.test(file.name);

  return {
    extension,
    detectedType,
    isHeicFile,
  };
}

export function normalizeTemplateIconFile(file: File, detectedType: string): File {
  if (!detectedType || detectedType === file.type) return file;
  return new File([file], file.name, { type: detectedType });
}

export function decodedHeicIconFileName(fileName: string): string {
  return fileName.replace(/\.(heic|heif)$/i, ".png");
}
