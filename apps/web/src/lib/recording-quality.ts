import { RECORDING_BITS_PER_SECOND } from "@walkthrough/shared";

import type { UserPreferences } from "@/lib/user-preferences";

let bitsPerSecond: number = RECORDING_BITS_PER_SECOND.std;

/** Follows Settings, Capture & Audio. The recorder reads it at each Start. */
export function setRecordingQuality(quality: UserPreferences["audioQuality"]): void {
  bitsPerSecond = RECORDING_BITS_PER_SECOND[quality];
}

export function recordingBitsPerSecond(): number {
  return bitsPerSecond;
}
