// Reduced from 44 -> 24 so each bar is wider in the per-pin carousel's
// narrower container. The global Audio panel uses its own component (44
// bars in a wider card); the chunkier-bar look reads as cleaner here.
export const WAVE_BARS = 24;
export const PLAYBACK_RATES = [0.5, 1, 1.5, 2] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

export type AudioCarouselPendingAudio = {
  id: string;
  status: "uploading" | "uploaded" | "error";
  mediaId?: string;
};

export function deterministicEnvelope(seedKey: string, n = WAVE_BARS): number[] {
  let seed = 0;
  for (let i = 0; i < seedKey.length; i++) {
    seed = (seed * 31 + seedKey.charCodeAt(i)) >>> 0;
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const r = (seed & 0xffff) / 0xffff;
    const env = 0.4 + 0.6 * Math.abs(Math.sin((i / n) * Math.PI * 2.5));
    out.push(Math.max(0.15, env * (0.4 + r * 0.6)));
  }
  return out;
}

export function getVisibleAudioItems<T extends { id: string }>(
  items: T[],
  pendingMediaId?: string,
): T[] {
  if (!pendingMediaId) return items;
  return items.filter((item) => item.id !== pendingMediaId);
}

export function hasAudioCarouselPendingSlide({
  recording,
  uploading,
  pendingAudio,
}: {
  recording?: unknown;
  uploading: boolean;
  pendingAudio: AudioCarouselPendingAudio | null;
}): boolean {
  return Boolean(recording || uploading || pendingAudio !== null);
}

export function getAudioCarouselTotalCount(
  visibleItemCount: number,
  pendingSlide: boolean,
): number {
  return visibleItemCount + (pendingSlide ? 1 : 0);
}

export function getAudioCarouselPendingKey({
  recording,
  uploading,
  pendingAudio,
}: {
  recording?: unknown;
  uploading: boolean;
  pendingAudio: AudioCarouselPendingAudio | null;
}): string {
  if (recording) return "recording";
  if (uploading) return "uploading";
  if (pendingAudio) return `pending:${pendingAudio.id}:${pendingAudio.status}`;
  return "none";
}

export function getIndexAfterPendingKeyChange({
  index,
  pendingSlide,
  totalCount,
}: {
  index: number;
  pendingSlide: boolean;
  totalCount: number;
}): number {
  const maxIndex = Math.max(0, totalCount - 1);
  return pendingSlide ? maxIndex : Math.min(index, maxIndex);
}

export function getSafeAudioCarouselIndex(index: number, totalCount: number): number {
  if (totalCount <= 0) return 0;
  return Math.min(index, totalCount - 1);
}

export function getAudioCarouselPendingIndex(visibleItemCount: number): number {
  return visibleItemCount;
}

export function isAudioCarouselPendingSlide({
  pendingSlide,
  safeIndex,
  visibleItemCount,
}: {
  pendingSlide: boolean;
  safeIndex: number;
  visibleItemCount: number;
}): boolean {
  return pendingSlide && safeIndex === visibleItemCount;
}

export function getPreviousAudioCarouselIndex(index: number): number {
  return Math.max(0, index - 1);
}

export function getNextAudioCarouselIndex(index: number, totalCount: number): number {
  return Math.min(totalCount - 1, index + 1);
}
