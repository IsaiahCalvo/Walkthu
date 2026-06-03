import "server-only";

import {
  assertWalkthroughStorageAvailable,
  type StorageQuotaClient,
} from "@/lib/storage-quota";
import type { AccountPlan } from "@/lib/account-plan";

type StorageBucket = {
  download: (
    path: string,
  ) => PromiseLike<{ data: Blob | null; error: { message?: string } | null }>;
  remove: (
    paths: string[],
  ) => PromiseLike<{ data?: unknown; error: { message?: string } | null }>;
};

export type UploadedObjectValidationClient = StorageQuotaClient & {
  storage: {
    from: (bucket: "walkthrough-assets") => StorageBucket;
  };
};

export type UploadedObjectValidationResult =
  | { ok: true; sizeBytes: number; mimeType: string }
  | { ok: false; reason: string };

const SVG_PREFIX_RE =
  /^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE\s+svg[^>]*>\s*)?<svg\b/i;

export async function validateUploadedWalkthroughObject(input: {
  supabase: UploadedObjectValidationClient;
  storagePath: string;
  maxBytes: number;
  plan: AccountPlan;
  rejectSvg?: boolean;
  allowedMimeTypes?: ReadonlySet<string>;
}): Promise<UploadedObjectValidationResult> {
  const bucket = input.supabase.storage.from("walkthrough-assets");
  const { data: blob, error } = await bucket.download(input.storagePath);
  if (error || !blob) {
    return {
      ok: false,
      reason: error?.message ?? "Uploaded file was not found.",
    };
  }

  if (blob.size <= 0) return { ok: false, reason: "Uploaded file is empty." };
  if (blob.size > input.maxBytes) {
    return { ok: false, reason: "Uploaded file is too large." };
  }

  const mimeType = (blob.type ?? "").split(";")[0].trim().toLowerCase();
  let headBytes: Uint8Array | null = null;
  let headText: string | null = null;
  if (input.allowedMimeTypes) {
    if (!mimeType || !input.allowedMimeTypes.has(mimeType)) {
      return { ok: false, reason: "Uploaded file type is not allowed." };
    }
    headBytes = new Uint8Array(await blob.slice(0, 64).arrayBuffer());
    if (!mimeMatchesBytes(mimeType, headBytes)) {
      return { ok: false, reason: "Uploaded file content does not match its type." };
    }
  }

  if (input.rejectSvg) {
    headText ??= new TextDecoder("utf-8", { fatal: false }).decode(
      await blob.slice(0, 512).arrayBuffer(),
    );
    if (SVG_PREFIX_RE.test(headText)) {
      return { ok: false, reason: "Upload rejected: SVG content detected." };
    }
  }

  const quota = await assertWalkthroughStorageAvailable({
    supabase: input.supabase,
    plan: input.plan,
    additionalBytes: 0,
  });
  if (!quota.ok) return quota;

  return { ok: true, sizeBytes: blob.size, mimeType };
}

function mimeMatchesBytes(mimeType: string, bytes: Uint8Array): boolean {
  if (mimeType === "application/pdf") return startsWith(bytes, [0x25, 0x50, 0x44, 0x46]);
  if (mimeType === "image/png") {
    return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  }
  if (mimeType === "image/jpeg") return startsWith(bytes, [0xff, 0xd8, 0xff]);
  if (mimeType === "image/gif") {
    return asciiAt(bytes, 0, "GIF87a") || asciiAt(bytes, 0, "GIF89a");
  }
  if (mimeType === "image/svg+xml") {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    return SVG_PREFIX_RE.test(text);
  }
  if (mimeType === "image/webp") {
    return asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "WEBP");
  }
  if (mimeType === "image/avif") return isIsoBaseMedia(bytes, ["avif", "avis"]);
  if (mimeType === "image/heic" || mimeType === "image/heif") {
    return isIsoBaseMedia(bytes, ["heic", "heix", "hevc", "hevx", "mif1", "msf1"]);
  }
  if (mimeType === "audio/mpeg") {
    return asciiAt(bytes, 0, "ID3") || (bytes[0] === 0xff && (bytes[1] ?? 0) >= 0xe0);
  }
  if (mimeType === "audio/wav") {
    return asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "WAVE");
  }
  if (mimeType === "audio/webm" || mimeType === "video/webm") {
    return startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3]);
  }
  if (
    mimeType === "audio/mp4" ||
    mimeType === "audio/x-m4a" ||
    mimeType === "audio/aac" ||
    mimeType === "video/mp4" ||
    mimeType === "video/quicktime" ||
    mimeType === "video/x-m4v"
  ) {
    return isIsoBaseMedia(bytes, ["mp41", "mp42", "isom", "iso2", "M4A ", "M4V ", "qt  "]);
  }
  return false;
}

function startsWith(bytes: Uint8Array, prefix: number[]): boolean {
  return prefix.every((value, index) => bytes[index] === value);
}

function asciiAt(bytes: Uint8Array, offset: number, value: string): boolean {
  return value
    .split("")
    .every((char, index) => bytes[offset + index] === char.charCodeAt(0));
}

function isIsoBaseMedia(bytes: Uint8Array, brands: string[]): boolean {
  if (!asciiAt(bytes, 4, "ftyp")) return false;
  const header = new TextDecoder("ascii", { fatal: false }).decode(bytes.slice(8, 64));
  return brands.some((brand) => header.includes(brand));
}

export async function removeWalkthroughStorageObject(
  supabase: UploadedObjectValidationClient,
  storagePath: string,
): Promise<void> {
  await supabase.storage.from("walkthrough-assets").remove([storagePath]);
}
