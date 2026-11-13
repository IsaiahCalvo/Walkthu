import {
  readDeviceCacheEntry,
  writeDeviceCacheEntry,
  type DeviceCacheEnv,
} from "./device-cache-db";
import { getDeviceCacheOwner } from "./device-cache-owner";

/** Whole-file budget across all walkthroughs on this device. */
export const PDF_BYTE_CACHE_BUDGET_BYTES = 400 * 1024 * 1024;
/** Larger files are not kept; one drawing set must not evict everything. */
export const PDF_BYTE_CACHE_MAX_FILE_BYTES = 120 * 1024 * 1024;

export type PdfDeviceCacheKey = {
  assetId: string;
  /** Floor asset storage paths are write-once, so they version the bytes. */
  storagePath: string;
};

type StoredPdfBytes = { bytes: ArrayBuffer };

function entryKey(key: PdfDeviceCacheKey) {
  return `${key.assetId}|${key.storagePath}`;
}

export function looksLikePdf(bytes: Uint8Array) {
  // "%PDF-" must appear in the first 1 KiB (the spec allows leading junk).
  const head = bytes.subarray(0, 1024);
  for (let i = 0; i + 4 < head.length; i += 1) {
    if (
      head[i] === 0x25 &&
      head[i + 1] === 0x50 &&
      head[i + 2] === 0x44 &&
      head[i + 3] === 0x46 &&
      head[i + 4] === 0x2d
    ) {
      return true;
    }
  }
  return false;
}

export async function loadCachedPdfBytes(
  key: PdfDeviceCacheKey,
  env?: DeviceCacheEnv,
): Promise<Uint8Array | null> {
  try {
    const owner = await getDeviceCacheOwner(env);
    if (!owner) return null;
    const stored = await readDeviceCacheEntry<StoredPdfBytes>(
      "pdfBytes",
      owner,
      entryKey(key),
      env,
    );
    if (!stored?.bytes || stored.bytes.byteLength === 0) return null;
    const bytes = new Uint8Array(stored.bytes);
    return looksLikePdf(bytes) ? bytes : null;
  } catch {
    return null;
  }
}

export async function storePdfBytes(
  key: PdfDeviceCacheKey,
  bytes: Uint8Array,
  env?: DeviceCacheEnv,
): Promise<boolean> {
  try {
    if (bytes.byteLength > PDF_BYTE_CACHE_MAX_FILE_BYTES) return false;
    if (!looksLikePdf(bytes)) return false;
    const owner = await getDeviceCacheOwner(env);
    if (!owner) return false;
    // Copy: pdf.js may transfer or reuse the buffer it handed out.
    const copy = bytes.slice().buffer;
    return await writeDeviceCacheEntry<StoredPdfBytes>(
      "pdfBytes",
      owner,
      entryKey(key),
      { bytes: copy },
      copy.byteLength,
      PDF_BYTE_CACHE_BUDGET_BYTES,
      env,
    );
  } catch {
    return false;
  }
}

/**
 * Resolves cached bytes, or null once `timeoutMs` passes, so a slow disk can
 * never hold the viewer back longer than a network start would.
 */
export function loadCachedPdfBytesWithin(
  key: PdfDeviceCacheKey,
  timeoutMs: number,
  env?: DeviceCacheEnv,
): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    void loadCachedPdfBytes(key, env).then((bytes) => {
      clearTimeout(timer);
      resolve(bytes);
    });
  });
}
