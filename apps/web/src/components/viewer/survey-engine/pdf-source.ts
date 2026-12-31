// Where a floor's PDF opens from for the Survey page engine (KAL-953): the
// same order as the react-pdf viewer (use-pdf-device-source.ts,
// pdf-renderer.tsx), as plain functions so one hook can open every floor.
//   1. this device's copy of the bytes, when it answers quickly;
//   2. the signed link the server just issued;
//   3. after an R2 link fails, the app's own file route (pdf-r2-fallback.ts).
// A copy downloaded from the network is kept on the device afterwards.

import {
  loadCachedPdfBytesWithin,
  storePdfBytes,
  type PdfDeviceCacheKey,
} from "@/lib/device-cache/pdf-byte-cache";
import { isPdfPasswordError } from "@/lib/pdf-passwords";
import { sentAWebPage } from "@/vendor/survey-home/webFilterAnswer.js";
import { pdfFallbackFileUrl, reportMissingR2Copy } from "../pdf-r2-fallback";

/** A company's web filter sent a page of its own in the file's place. */
export class WebPageCame extends Error {
  name = "WebPageCame";
}

/** pdf.js says only "no PDF" or a status, so the address is asked once more what it sends. */
async function whatCame(error: unknown, url: string): Promise<unknown> {
  const { name, status } = (error ?? {}) as { name?: string; status?: number };
  if (name !== "InvalidPDFException" && !(status && status >= 400 && status < 500)) return error;
  const answer = await fetch(url, { headers: { range: "bytes=0-0" }, cache: "no-store" }).catch(() => null);
  void answer?.body?.cancel().catch(() => {});
  return answer && sentAWebPage(answer) ? new WebPageCame("A web page came instead of the file.") : error;
}

/** A disk read slower than this is abandoned for the network (as use-pdf-device-source.ts). */
export const DEVICE_LOOKUP_TIMEOUT_MS = 400;
/** Wait for first paint and early interaction before copying bytes to disk. */
export const DEVICE_STORE_DELAY_MS = 3_000;

export type PdfDeviceSource =
  | { kind: "device"; data: Uint8Array }
  | { kind: "network"; url: string };

export async function resolvePdfDeviceSource(
  signedUrl: string,
  cacheKey: PdfDeviceCacheKey | null,
  options: { skipDevice?: boolean; lookup?: typeof loadCachedPdfBytesWithin } = {},
): Promise<PdfDeviceSource> {
  if (!options.skipDevice && cacheKey?.assetId && cacheKey.storagePath) {
    const lookup = options.lookup ?? loadCachedPdfBytesWithin;
    const data = await lookup(cacheKey, DEVICE_LOOKUP_TIMEOUT_MS).catch(() => null);
    if (data) return { kind: "device", data };
  }
  return { kind: "network", url: signedUrl };
}

type Openable<D> = (params: Record<string, unknown>) => { promise: Promise<D>; destroy: () => unknown };

export type OpenedPdf<D> = { doc: D; source: PdfDeviceSource["kind"]; url: string | null };

/**
 * Opens one floor's PDF, trying the device copy, the signed link and the R2
 * fallback in turn. `open` is pdf.js's getDocument; `params` its options.
 */
export async function openFloorPdf<D extends { getData?: () => Promise<Uint8Array> }>({
  signedUrl,
  assetId,
  storagePath,
  open,
  params,
  isCancelled = () => false,
  storeDelayMs = DEVICE_STORE_DELAY_MS,
}: {
  signedUrl: string;
  assetId: string;
  storagePath: string | null;
  open: Openable<D>;
  params: Record<string, unknown>;
  isCancelled?: () => boolean;
  storeDelayMs?: number;
}): Promise<OpenedPdf<D>> {
  const cacheKey = storagePath ? { assetId, storagePath } : null;
  const attempt = async (source: PdfDeviceSource) => {
    const task = open(
      source.kind === "device"
        ? { ...params, data: source.data.slice() }
        : { ...params, url: source.url },
    );
    try {
      return await task.promise;
    } catch (error) {
      void Promise.resolve().then(() => task.destroy()).catch(() => {});
      throw error;
    }
  };
  const first = await resolvePdfDeviceSource(signedUrl, cacheKey);
  if (first.kind === "device") {
    try {
      return { doc: await attempt(first), source: "device", url: null };
    } catch (error) {
      // The network's copy has the same password; asking it again is no help.
      if (isPdfPasswordError(error)) throw error;
      // A corrupt device copy is no evidence that the remote file is missing.
    }
  }
  try {
    const doc = await attempt({ kind: "network", url: signedUrl });
    if (cacheKey && typeof doc.getData === "function" && typeof window !== "undefined") {
      window.setTimeout(() => {
        if (isCancelled()) return;
        void doc.getData!()
          .then((bytes) => storePdfBytes(cacheKey, bytes))
          .catch(() => {
            // Document closed or bytes unavailable; try again next open.
          });
      }, storeDelayMs);
    }
    return { doc, source: "network", url: signedUrl };
  } catch (error) {
    if (isPdfPasswordError(error)) throw error;
    const fallback = pdfFallbackFileUrl(signedUrl, assetId, storagePath);
    if (isCancelled()) throw error;
    if (!fallback) throw await whatCame(error, signedUrl);
    if (typeof navigator === "undefined" || navigator.onLine !== false) reportMissingR2Copy(assetId);
    const doc = await attempt({ kind: "network", url: fallback }).catch(async (again) => {
      throw await whatCame(again, fallback);
    });
    return { doc, source: "network", url: fallback };
  }
}
