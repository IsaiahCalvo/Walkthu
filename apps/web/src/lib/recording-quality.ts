import type { UserPreferences } from "@/lib/user-preferences";

const BITS_PER_SECOND: Record<UserPreferences["audioQuality"], number> = {
  low: 32_000,
  std: 64_000,
  high: 128_000,
};

let bitsPerSecond = BITS_PER_SECOND.std;

/** Follows Settings, Capture & Audio. The recorder reads it at each Start. */
export function setRecordingQuality(quality: UserPreferences["audioQuality"]): void {
  bitsPerSecond = BITS_PER_SECOND[quality];
}

export function recordingBitsPerSecond(): number {
  return bitsPerSecond;
}
