import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { activeAudioCapture } from "./activeAudioCapture";

const TAG = "paused-take";

/**
 * An iPhone that locks itself ends a paused take (endsIfLeftPaused), and by
 * default it locks after 30 seconds. So the screen stays on during a pause,
 * and the take waits as long as the person does.
 */
export function keepScreenOnWhilePaused(capture: Pick<typeof activeAudioCapture, "getSnapshot" | "subscribe"> = activeAudioCapture) {
  let on = false;
  return capture.subscribe(() => {
    const take = capture.getSnapshot().active;
    const paused = Boolean(take?.endsIfLeftPaused && take.pausedAtMs !== null);
    if (paused === on) return;
    on = paused;
    void (paused ? activateKeepAwakeAsync(TAG) : deactivateKeepAwake(TAG)).catch(() => undefined);
  });
}
