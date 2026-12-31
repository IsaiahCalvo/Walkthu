import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { uploadsInFlight } from "@/lib/pending-media";
import { normalizeAudioMime } from "@/lib/pin-audio";
import { seekableSound } from "@/vendor/survey-viewer/src/utils/seekableSound.js";
import type { AudioRecorderHandle } from "./audio-recorder";

/** Written at most this often, and less often as it grows: each time writes it whole. */
const EVERY_MS = 2000;
const SHARE_OF_LENGTH = 0.02;

/**
 * Keeps what is being said into a Node on this device while it is recorded. A
 * reload, a crash or a dead battery lost all of it (KAL-1054). The walk's own
 * recording does the same (recording-chunk-store.ts), and like it, a page that
 * is about to close asks first. If the page ends all the same, the clip waits
 * here as an unsent file does, and goes on its Node at the next open.
 */
export function keepWhileRecording(
  recorder: AudioRecorderHandle,
  to: () => { walkthroughId?: string; nodeId: string },
): AudioRecorderHandle {
  const capturedAtMs = Date.now();
  const localId = `audio-said-${capturedAtMs}-${Math.random().toString(36).slice(2, 8)}`;
  let keptUntil = 0;
  let reading = false;
  let over = false;

  async function keep() {
    const { walkthroughId, nodeId } = to();
    const durationMs = recorder.getElapsedMs();
    if (reading || !walkthroughId || isDeviceWalkthrough(walkthroughId)) return;
    if (durationMs - keptUntil < Math.max(EVERY_MS, durationMs * SHARE_OF_LENGTH)) return;
    const said = recorder.soFar();
    if (!said) return;
    reading = true;
    const blob = await seekableSound(said.blob);
    reading = false;
    if (over) return;
    keptUntil = durationMs;
    uploadsInFlight.track(localId, {
      localId,
      walkthroughId,
      nodeId,
      kind: "audio",
      file: new File([blob], `recording-${capturedAtMs}.${said.fileExtension}`, { type: normalizeAudioMime(said.mimeType) }),
      durationMs,
      capturedAtMs,
    });
  }
  const timer = setInterval(() => void keep(), 1000);
  const askFirst = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    // Older browsers still need a value here to show the prompt.
    event.returnValue = "";
  };
  window.addEventListener("beforeunload", askFirst);
  function end() {
    over = true;
    clearInterval(timer);
    window.removeEventListener("beforeunload", askFirst);
  }

  return {
    ...recorder,
    // The finished clip takes the same id, so it is never kept twice.
    stop: async () => {
      end();
      return { ...(await recorder.stop()), localId };
    },
    cancel: () => {
      end();
      recorder.cancel();
      uploadsInFlight.forget(localId);
    },
  };
}
