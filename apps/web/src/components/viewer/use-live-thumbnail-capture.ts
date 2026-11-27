"use client";

import { useEffect } from "react";
import {
  loadLiveThumbnail,
  storeLiveThumbnail,
} from "@/lib/device-cache/live-thumbnail-cache";
import type { FloorRecord } from "@/lib/walkthroughs";
import { resolveActiveFloorAsset } from "./floor-rail-model";
import {
  drawPageThumbnail,
  findPageThumbnailParts,
  pageThumbnailSignature,
} from "./live-thumbnail-capture";

/** First look after open, once the first raster has had time to paint. */
const FIRST_CAPTURE_DELAY_MS = 2_500;
/** One capture per burst of edits, never per stroke. */
const EDIT_SETTLE_MS = 3_000;
/** Never draw while the user is mid-gesture. */
const INPUT_QUIET_MS = 1_200;
const RETRY_MS = 2_000;
const MAX_ATTEMPTS_WITHOUT_RASTER = 10;

/** The page the Home card shows: page 1 of the lowest floor, as the server picks it. */
export function homeCardPage(floors: readonly FloorRecord[]) {
  let first: FloorRecord | null = null;
  for (const floor of floors) {
    if (!first || floor.level_index < first.level_index) first = floor;
  }
  if (!first) return null;
  const asset = resolveActiveFloorAsset(first);
  if (!asset) return null;
  return {
    pageKey: `${first.id}:0`,
    assetKey: `${asset.id}|${asset.storage_path}`,
  };
}

/**
 * Keeps this walkthrough's Home card picture current: page 1 with its nodes
 * and drawings (Survey's useDocumentThumbnailCapture). Runs once after open,
 * ~3 s after the page stops changing, and when the viewer is left.
 */
export function useLiveThumbnailCapture({
  walkthroughId,
  floors,
  enabled,
}: {
  walkthroughId: string;
  floors: readonly FloorRecord[];
  enabled: boolean;
}) {
  const target = homeCardPage(floors);
  const pageKey = target?.pageKey ?? null;
  const assetKey = target?.assetKey ?? null;

  useEffect(() => {
    if (!enabled || !pageKey || !assetKey) return;
    let disposed = false;
    let storedSignature: string | null = null;
    let signatureLoaded = false;
    let timer: number | null = null;
    let lastInputAt = 0;
    let pointerDown = false;
    let attemptsWithoutRaster = 0;
    let capturing = false;

    void loadLiveThumbnail(walkthroughId).then((thumb) => {
      storedSignature = thumb?.signature ?? null;
      signatureLoaded = true;
    });

    const schedule = (delay: number) => {
      if (disposed) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        void attempt();
      }, delay);
    };

    const capture = async (force: boolean) => {
      if (capturing || !signatureLoaded) return "skipped" as const;
      const parts = findPageThumbnailParts(pageKey);
      if (!parts || !parts.base) return "no-raster" as const;
      const signature = pageThumbnailSignature(assetKey, parts);
      if (!force && signature === storedSignature) return "unchanged" as const;
      capturing = true;
      try {
        const drawn = await drawPageThumbnail(parts);
        if (!drawn) return "no-raster" as const;
        const stored = await storeLiveThumbnail(walkthroughId, {
          ...drawn,
          signature,
          capturedAt: Date.now(),
        });
        if (stored) storedSignature = signature;
        return "captured" as const;
      } finally {
        capturing = false;
      }
    };

    async function attempt() {
      if (disposed) return;
      const quietFor = Date.now() - lastInputAt;
      if (
        pointerDown ||
        quietFor < INPUT_QUIET_MS ||
        document.visibilityState !== "visible" ||
        !signatureLoaded
      ) {
        schedule(Math.max(INPUT_QUIET_MS - quietFor, 400));
        return;
      }
      const result = await capture(false);
      if (result === "no-raster" || result === "skipped") {
        attemptsWithoutRaster += 1;
        if (attemptsWithoutRaster < MAX_ATTEMPTS_WITHOUT_RASTER) schedule(RETRY_MS);
        return;
      }
      attemptsWithoutRaster = 0;
    }

    const onInput = () => {
      lastInputAt = Date.now();
    };
    const onPointerDown = () => {
      pointerDown = true;
      onInput();
    };
    const onPointerUp = () => {
      pointerDown = false;
      onInput();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerUp, true);
    window.addEventListener("keydown", onInput, true);
    window.addEventListener("wheel", onInput, { capture: true, passive: true });

    // Any change under the viewer may be an edit; the signature check makes
    // zoom and hover changes cost one cheap comparison, not a capture.
    const viewport =
      document.querySelector(`[data-page-key="${CSS.escape(pageKey)}"]`)?.closest(
        '[data-testid="viewer-viewport"]',
      ) ?? document.body;
    const observer = new MutationObserver(() => {
      attemptsWithoutRaster = 0;
      schedule(EDIT_SETTLE_MS);
    });
    observer.observe(viewport, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        "d",
        "style",
        "data-pin-id",
        "data-annotation-id",
        "data-view-rotation",
      ],
    });

    const onPageHide = () => {
      void capture(false);
    };
    window.addEventListener("pagehide", onPageHide);

    schedule(FIRST_CAPTURE_DELAY_MS);

    return () => {
      // Leaving the viewer: save any unsaved edit or page turn from the
      // currently drawn page (`capture` is a fast no-op if unchanged).
      void capture(false);
      disposed = true;
      if (timer !== null) window.clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
      window.removeEventListener("keydown", onInput, true);
      window.removeEventListener("wheel", onInput, true);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [assetKey, enabled, pageKey, walkthroughId]);
}
