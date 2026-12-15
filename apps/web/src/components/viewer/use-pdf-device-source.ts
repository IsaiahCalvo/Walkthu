"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  loadCachedPdfBytesWithin,
  storePdfBytes,
  type PdfDeviceCacheKey,
} from "@/lib/device-cache/pdf-byte-cache";

/** A disk read slower than this is abandoned for the network. */
const DEVICE_LOOKUP_TIMEOUT_MS = 400;
/** Wait for first paint and early interaction before copying bytes to disk. */
const DEVICE_STORE_DELAY_MS = 3_000;

export type PdfDocumentSource = "pending" | "device" | "network";

type DataLoadable = { getData: () => Promise<Uint8Array> };

type State =
  | { file: string; source: "pending" }
  | { file: string; source: "network" }
  | { file: string; source: "device"; data: Uint8Array };

/**
 * Chooses where a PDF document loads from. When this device already holds
 * the asset's bytes, pdf.js reads them from memory instead of the network.
 * Otherwise it streams from the signed link as before, and once the page is
 * up the downloaded bytes are kept for next time.
 *
 * Only looked up for a link the server just issued for this asset, so the
 * cache never outlives the server's access check.
 */
export function usePdfDeviceSource(
  file: string,
  cacheKey: PdfDeviceCacheKey | null,
  skipDeviceCopy = false,
) {
  const assetId = cacheKey?.assetId ?? null;
  const storagePath = cacheKey?.storagePath ?? null;
  const [state, setState] = useState<State>(() => ({
    file,
    source: assetId && storagePath ? "pending" : "network",
  }));
  const current: State =
    skipDeviceCopy ? { file, source: "network" } : state.file === file
      ? state
      : { file, source: assetId && storagePath ? "pending" : "network" };

  useEffect(() => {
    if (skipDeviceCopy || !assetId || !storagePath) return;
    let cancelled = false;
    void loadCachedPdfBytesWithin(
      { assetId, storagePath },
      DEVICE_LOOKUP_TIMEOUT_MS,
    ).then((data) => {
      if (cancelled) return;
      setState(
        data
          ? { file, source: "device", data }
          : { file, source: "network" },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [assetId, storagePath, file, skipDeviceCopy]);

  const deviceData = current.source === "device" ? current.data : null;
  const documentFile = useMemo(() => {
    if (current.source === "pending") return null;
    // pdf.js may transfer the buffer to its worker, so it gets its own copy.
    return deviceData ? { data: deviceData.slice() } : file;
  }, [current.source, deviceData, file]);

  const storeTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (storeTimerRef.current !== null) {
        window.clearTimeout(storeTimerRef.current);
      }
    },
    [],
  );

  const rememberDocument = useCallback(
    (pdf: DataLoadable) => {
      if (current.source !== "network" || !assetId || !storagePath) return;
      if (storeTimerRef.current !== null) {
        window.clearTimeout(storeTimerRef.current);
      }
      storeTimerRef.current = window.setTimeout(() => {
        storeTimerRef.current = null;
        void pdf
          .getData()
          .then((bytes) => storePdfBytes({ assetId, storagePath }, bytes))
          .catch(() => {
            // Document closed or bytes unavailable; try again next open.
          });
      }, DEVICE_STORE_DELAY_MS);
    },
    [assetId, current.source, storagePath],
  );

  return {
    documentFile,
    source: current.source as PdfDocumentSource,
    rememberDocument,
  };
}
