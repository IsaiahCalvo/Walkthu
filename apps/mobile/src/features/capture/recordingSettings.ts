import { RECORDING_BITS_PER_SECOND } from "@walkthrough/shared";

import type { ActiveRecordingRecorder } from "./activeAudioCapture";

/**
 * One voice channel, small enough that a long walk fits one file (KAL-980).
 * At 44.1 kHz this bit rate goes on hiss that speech to text can't hear, and
 * more words came out wrong in a loud room. At 24 kHz the words match the old
 * 128 kbps stereo setting.
 */
export const VOICE_SETTINGS = {
  numberOfChannels: 1,
  sampleRate: 24_000,
  bitRate: RECORDING_BITS_PER_SECOND.std,
} as const;

type NativeRecorder<Options> = Omit<ActiveRecordingRecorder, "prepareToRecordAsync"> & {
  prepareToRecordAsync: (options?: Partial<Options>) => Promise<void>;
};

/**
 * Prepares each take with the voice settings. A phone that refuses them
 * records with `usual`, the settings every phone has used so far: a bigger
 * file beats no recording.
 */
export function withVoiceSettings<Options extends object>(
  recorder: NativeRecorder<Options>,
  usual: Options,
): ActiveRecordingRecorder {
  return {
    get uri() {
      return recorder.uri;
    },
    prepareToRecordAsync: async () => {
      try {
        await recorder.prepareToRecordAsync({ ...usual, ...VOICE_SETTINGS });
      } catch (error) {
        console.warn("[recording] voice settings refused, using the usual ones", error);
        await recorder.prepareToRecordAsync(usual);
      }
    },
    record: () => recorder.record(),
    pause: () => recorder.pause?.(),
    stop: () => recorder.stop(),
    getStatus: () => recorder.getStatus(),
  };
}
