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
