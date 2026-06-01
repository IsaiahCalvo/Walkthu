export type MediaCarouselPendingMedia = {
  mediaId?: string;
};

export function getVisibleMediaItems<T extends { id: string }>(
  items: T[],
  pendingUploads: ReadonlyArray<MediaCarouselPendingMedia>,
): T[] {
  if (pendingUploads.length === 0) return items;
  const pendingMediaIds = new Set(
    pendingUploads
      .map((upload) => upload.mediaId)
      .filter((mediaId): mediaId is string => Boolean(mediaId)),
  );
  if (pendingMediaIds.size === 0) return items;
  return items.filter((item) => !pendingMediaIds.has(item.id));
}

export function getInitialMediaCarouselIndex(visibleItemCount: number): number {
  return Math.max(0, visibleItemCount - 1);
}

export function getMediaCarouselTotalCount(
  visibleItemCount: number,
  pendingUploadCount: number,
): number {
  return visibleItemCount + pendingUploadCount;
}

export function getSafeMediaCarouselIndex(
  index: number,
  totalCount: number,
): number {
  if (totalCount <= 0) return 0;
  return Math.min(index, totalCount - 1);
}

export function isMediaCarouselPendingSlide({
  safeIndex,
  visibleItemCount,
}: {
  safeIndex: number;
  visibleItemCount: number;
}): boolean {
  return safeIndex >= visibleItemCount;
}

export function getPendingMediaUploadIndex({
  safeIndex,
  visibleItemCount,
}: {
  safeIndex: number;
  visibleItemCount: number;
}): number {
  return safeIndex - visibleItemCount;
}

export function getLatestPendingMediaCarouselIndex({
  visibleItemCount,
  pendingUploadCount,
}: {
  visibleItemCount: number;
  pendingUploadCount: number;
}): number {
  return visibleItemCount + pendingUploadCount - 1;
}

export function getMediaCarouselIndexAfterDelete({
  safeIndex,
  visibleItemCount,
}: {
  safeIndex: number;
  visibleItemCount: number;
}): number {
  if (safeIndex >= visibleItemCount - 1 && safeIndex > 0) return safeIndex - 1;
  return safeIndex;
}

export function getPreviousMediaCarouselIndex(index: number): number {
  return Math.max(0, index - 1);
}

export function getNextMediaCarouselIndex(
  index: number,
  totalCount: number,
): number {
  return Math.min(totalCount - 1, index + 1);
}
