import "server-only";

import {
  assertWalkthroughStorageAvailable,
  type StorageQuotaClient,
} from "@/lib/storage-quota";
import { looksLikePdf } from "@/lib/device-cache/pdf-byte-cache";
import type { AccountPlan, BillingPlanId } from "@/lib/account-plan";

type StorageBucket = {
  download: (
    path: string,
  ) => PromiseLike<{ data: Blob | null; error: { message?: string } | null }>;
  remove: (
    paths: string[],
  ) => PromiseLike<{ data?: unknown; error: { message?: string } | null }>;
};

type StorageObjectMetadata = Record<string, unknown> | null | undefined;

type RangedStorageBucket = {
  list: (
    path: string,
    options: { limit: number; search: string },
  ) => PromiseLike<{
    data: Array<{ name: string; metadata?: StorageObjectMetadata }> | null;
    error: { message?: string } | null;
  }>;
  createSignedUrl: (
    path: string,
    expiresIn: number,
  ) => PromiseLike<{
    data: { signedUrl: string } | null;
    error: { message?: string } | null;
  }>;
  remove: (
    paths: string[],
  ) => PromiseLike<{ data?: unknown; error: { message?: string } | null }>;
};

export type UploadedObjectValidationClient = StorageQuotaClient & {
  storage: {
    from: (bucket: "walkthrough-assets") => StorageBucket;
  };
};

export type RangedUploadedObjectValidationClient = {
  storage: {
    from: (bucket: "walkthrough-assets") => RangedStorageBucket;
  };
};

export type UploadedObjectValidationResult =
  | { ok: true; sizeBytes: number; mimeType: string }
  | { ok: false; reason: string };

export type RangedUploadedObjectValidationResult =
  | { ok: true; sizeBytes: number; mimeType: string }
  | {
      ok: false;
      code:
        | "content_mismatch"
        | "mime_mismatch"
        | "object_empty"
        | "object_missing"
        | "object_too_large"
        | "quota_exceeded"
        | "size_mismatch"
        | "storage_unavailable";
      reason: string;
      quarantine: boolean;
    };

/** Enough of a file's start for mimeMatchesBytes. */
export const FILE_HEAD_BYTES = 1024;

const SVG_PREFIX_RE =
  /^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE\s+svg[^>]*>\s*)?<svg\b/i;

export async function validateUploadedWalkthroughObject(input: {
  supabase: UploadedObjectValidationClient;
  storagePath: string;
  maxBytes: number;
  plan: AccountPlan;
  billingPlanId?: BillingPlanId;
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

  if (blob.size <= 0) return { ok: false, reason: "This file is empty. Pick another one." };
  if (blob.size > input.maxBytes) {
    return { ok: false, reason: "This file is too large." };
  }

  const mimeType = (blob.type ?? "").split(";")[0].trim().toLowerCase();
  let headBytes: Uint8Array | null = null;
  let headText: string | null = null;
  if (input.allowedMimeTypes) {
    if (!mimeType || !input.allowedMimeTypes.has(mimeType)) {
      return { ok: false, reason: "This kind of file can’t be added here." };
    }
    headBytes = new Uint8Array(await blob.slice(0, FILE_HEAD_BYTES).arrayBuffer());
    if (!mimeMatchesBytes(mimeType, headBytes)) {
      return { ok: false, reason: "This file couldn’t be read. It may be damaged, or have the wrong ending in its name." };
    }
  }

  if (input.rejectSvg) {
    headText ??= new TextDecoder("utf-8", { fatal: false }).decode(
      await blob.slice(0, 512).arrayBuffer(),
    );
    if (SVG_PREFIX_RE.test(headText)) {
      return { ok: false, reason: "SVG pictures can’t be added here." };
    }
  }

  const quota = await assertWalkthroughStorageAvailable({
    supabase: input.supabase,
    plan: input.plan,
    billingPlanId: input.billingPlanId,
    additionalBytes: 0,
  });
  if (!quota.ok) return quota;

  return { ok: true, sizeBytes: blob.size, mimeType };
}

const UPLOADED_OBJECT_HEAD_BYTES = 64;
const UPLOADED_OBJECT_SIGNED_URL_SECONDS = 60;
const UPLOADED_OBJECT_RANGE_TIMEOUT_MS = 15_000;

export async function validateUploadedWalkthroughObjectRange(input: {
  supabase: RangedUploadedObjectValidationClient;
  quotaSupabase?: StorageQuotaClient;
  storagePath: string;
  maxBytes: number;
  expectedSizeBytes?: number;
  plan?: AccountPlan;
  billingPlanId?: BillingPlanId;
  allowedMimeTypes: ReadonlySet<string>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<RangedUploadedObjectValidationResult> {
  const separator = input.storagePath.lastIndexOf("/");
  if (separator <= 0 || separator === input.storagePath.length - 1) {
    return rangedFailure(
      "object_missing",
      "Uploaded audio was not found.",
      false,
    );
  }

  const folder = input.storagePath.slice(0, separator);
  const filename = input.storagePath.slice(separator + 1);
  const bucket = input.supabase.storage.from("walkthrough-assets");
  const listed = await bucket.list(folder, { limit: 10, search: filename });
  if (listed.error) {
    return rangedFailure(
      "storage_unavailable",
      "Uploaded audio could not be verified.",
      false,
    );
  }
  const object = listed.data?.find((entry) => entry.name === filename);
  if (!object) {
    return rangedFailure(
      "object_missing",
      "Uploaded audio was not found.",
      false,
    );
  }

  const sizeBytes = positiveMetadataNumber(object.metadata?.size);
  if (!sizeBytes) {
    return rangedFailure("object_empty", "Uploaded audio is empty.", true);
  }
  if (sizeBytes > input.maxBytes) {
    return rangedFailure(
      "object_too_large",
      "Uploaded audio is too large (the most is 50 MB).",
      true,
    );
  }
  if (
    input.expectedSizeBytes !== undefined &&
    sizeBytes !== input.expectedSizeBytes
  ) {
    return rangedFailure(
      "size_mismatch",
      "Uploaded audio size does not match the captured file.",
      true,
    );
  }

  const mimeType = metadataMimeType(object.metadata);
  if (!mimeType || !input.allowedMimeTypes.has(mimeType)) {
    return rangedFailure(
      "mime_mismatch",
      "Uploaded audio type is not allowed.",
      true,
    );
  }

  const signed = await bucket.createSignedUrl(
    input.storagePath,
    UPLOADED_OBJECT_SIGNED_URL_SECONDS,
  );
  if (signed.error || !signed.data?.signedUrl) {
    return rangedFailure(
      "storage_unavailable",
      "Uploaded audio could not be verified.",
      false,
    );
  }

  let response: Response;
  try {
    response = await (input.fetchImpl ?? fetch)(signed.data.signedUrl, {
      headers: { range: `bytes=0-${UPLOADED_OBJECT_HEAD_BYTES - 1}` },
      cache: "no-store",
      signal: AbortSignal.timeout(
        input.timeoutMs ?? UPLOADED_OBJECT_RANGE_TIMEOUT_MS,
      ),
    });
  } catch {
    return rangedFailure(
      "storage_unavailable",
      "Uploaded audio could not be verified.",
      false,
    );
  }

  const contentRange = parseContentRange(response.headers.get("content-range"));
  if (
    response.status !== 206 ||
    !contentRange ||
    contentRange.start !== 0 ||
    contentRange.end >= UPLOADED_OBJECT_HEAD_BYTES ||
    contentRange.total !== sizeBytes
  ) {
    await response.body?.cancel().catch(() => undefined);
    return rangedFailure(
      "storage_unavailable",
      "Uploaded audio could not be range-verified.",
      false,
    );
  }

  const responseMime = normalizeMimeType(response.headers.get("content-type"));
  if (responseMime && responseMime !== mimeType) {
    await response.body?.cancel().catch(() => undefined);
    return rangedFailure(
      "mime_mismatch",
      "Uploaded audio type does not match its metadata.",
      true,
    );
  }

  const bytes = await readCappedResponseBytes(
    response,
    UPLOADED_OBJECT_HEAD_BYTES,
  );
  if (
    !bytes ||
    bytes.byteLength === 0 ||
    bytes.byteLength > UPLOADED_OBJECT_HEAD_BYTES ||
    bytes.byteLength !== contentRange.end - contentRange.start + 1 ||
    !mimeMatchesBytes(mimeType, bytes)
  ) {
    return rangedFailure(
      "content_mismatch",
      "This audio couldn’t be read. It may be damaged, or have the wrong ending in its name.",
      true,
    );
  }

  if (input.quotaSupabase && input.plan) {
    const quota = await assertWalkthroughStorageAvailable({
      supabase: input.quotaSupabase,
      plan: input.plan,
      billingPlanId: input.billingPlanId,
      additionalBytes: 0,
    });
    // The check failing says nothing about the file: keep it, and let the
    // device finish the upload again later.
    if (!quota.ok && quota.error) return rangedFailure("storage_unavailable", quota.reason, false);
    if (!quota.ok) {
      return rangedFailure("quota_exceeded", quota.reason, true);
    }
  }

  return { ok: true, sizeBytes, mimeType };
}

async function readCappedResponseBytes(response: Response, maxBytes: number) {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export function mimeMatchesBytes(mimeType: string, bytes: Uint8Array): boolean {
  // Some scanners and mail programs put bytes in front. Readers take "%PDF-"
  // anywhere in the first 1024 bytes.
  if (mimeType === "application/pdf") {
    return startsWith(bytes, [0x25, 0x50, 0x44, 0x46]) || looksLikePdf(bytes);
  }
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
  if (mimeType === "audio/aac") {
    return bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xf6) === 0xf0;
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
    mimeType === "video/mp4" ||
    mimeType === "video/quicktime" ||
    mimeType === "video/x-m4v"
  ) {
    return isIsoBaseMedia(bytes, ["mp41", "mp42", "isom", "iso2", "M4A ", "M4V ", "qt  "]);
  }
  return false;
}

function rangedFailure(
  code: Extract<RangedUploadedObjectValidationResult, { ok: false }>["code"],
  reason: string,
  quarantine: boolean,
): RangedUploadedObjectValidationResult {
  return { ok: false, code, reason, quarantine };
}

function positiveMetadataNumber(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

function metadataMimeType(metadata: StorageObjectMetadata) {
  if (!metadata) return null;
  return normalizeMimeType(
    metadata.mimetype ?? metadata.mimeType ?? metadata.contentType,
  );
}

function normalizeMimeType(value: unknown) {
  if (typeof value !== "string") return null;
  const normalized = value.split(";")[0]?.trim().toLowerCase();
  return normalized || null;
}

function parseContentRange(value: string | null) {
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(value ?? "");
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  const total = Number(match[3]);
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    !Number.isSafeInteger(total) ||
    start < 0 ||
    end < start ||
    total <= end
  ) {
    return null;
  }
  return { start, end, total };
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
