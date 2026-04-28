"use client";
import { useState, useTransition } from "react";
import {
  CAROUSEL_VIEWPORT_CLASS,
  CAROUSEL_THUMB_COMPACT_CLASS,
  CAROUSEL_THUMB_FULL_CLASS,
  CAROUSEL_CHEVRON_CLASS,
  CAROUSEL_CHEVRON_PREV_CLASS,
  CAROUSEL_CHEVRON_NEXT_CLASS,
  CAROUSEL_PAGINATION_CLASS,
  CAROUSEL_THUMB_DELETE_X_CLASS,
} from "./carousel-styles";
import { deleteMediaAction } from "@/app/actions";
import type { MediaRecord } from "@/lib/walkthroughs";

export type MediaCarouselProps = {
  items: MediaRecord[];
  thumbSize: "compact" | "full";
  onDeleted?: (id: string) => void;
};

/**
 * Slide-deck carousel for photo + video media items attached to a pin.
 *
 * - Chevrons `‹` / `›` shown only when items.length > 1.
 * - Pagination counter `{i+1} / {N}` shown when items.length > 1.
 * - Hover `×` delete via deleteMediaAction. D-29: returns null when items is empty.
 * - thumbSize "compact" = 56×56px (popup), "full" = 80×80px (sidebar). UI-SPEC §Spacing.
 */
export function MediaCarousel({ items, thumbSize, onDeleted }: MediaCarouselProps) {
  const [index, setIndex] = useState(0);
  const [, startDelete] = useTransition();

  if (items.length === 0) return null;

  const safeIndex = Math.min(index, items.length - 1);
  const item = items[safeIndex];
  const thumbClass =
    thumbSize === "compact" ? CAROUSEL_THUMB_COMPACT_CLASS : CAROUSEL_THUMB_FULL_CLASS;

  function handleDelete() {
    startDelete(async () => {
      const result = await deleteMediaAction({ mediaAssetId: item.id });
      if (result.ok) {
        onDeleted?.(item.id);
        // Move index back if we deleted the last item.
        if (safeIndex >= items.length - 1 && safeIndex > 0) {
          setIndex(safeIndex - 1);
        }
      }
    });
  }

  const isImage = item.kind === "photo";
  const isVideo = item.kind === "video";

  return (
    <div data-testid="media-carousel">
      <div className={CAROUSEL_VIEWPORT_CLASS}>
        {items.length > 1 && (
          <button
            type="button"
            aria-label="Previous item"
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            disabled={safeIndex === 0}
            className={`${CAROUSEL_CHEVRON_CLASS} ${CAROUSEL_CHEVRON_PREV_CLASS}`}
          >
            ‹
          </button>
        )}

        <div className="group relative">
          {isImage && (
            <img
              src={item.signedUrl ?? ""}
              alt=""
              className={thumbClass}
            />
          )}
          {isVideo && (
            <video
              src={item.signedUrl ?? ""}
              className={thumbClass}
              muted
              playsInline
              preload="metadata"
            />
          )}

          {/* Hover × delete (UI-SPEC §Carousel states) */}
          <button
            type="button"
            aria-label="Remove item"
            title="Remove"
            onClick={handleDelete}
            className={CAROUSEL_THUMB_DELETE_X_CLASS}
          >
            ×
          </button>
        </div>

        {items.length > 1 && (
          <button
            type="button"
            aria-label="Next item"
            onClick={() => setIndex((i) => Math.min(items.length - 1, i + 1))}
            disabled={safeIndex === items.length - 1}
            className={`${CAROUSEL_CHEVRON_CLASS} ${CAROUSEL_CHEVRON_NEXT_CLASS}`}
          >
            ›
          </button>
        )}
      </div>

      {items.length > 1 && (
        <div className={CAROUSEL_PAGINATION_CLASS}>
          {safeIndex + 1} / {items.length}
        </div>
      )}
    </div>
  );
}
