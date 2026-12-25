import { sendAllTypedNow } from "@/components/viewer/pin-layer/typed-saves";
import { countWaitingChanges, retryWaitingChanges } from "@/components/viewer/use-sync-status";
import { isViewerOpen } from "@/lib/desktop/marks-shown";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { savesInFlight } from "@/lib/saves-in-flight";

const LOOK_EVERY_MS = 150;
/** Most saves are answered by now; what isn't may need another try. */
const TRY_AGAIN_AFTER_MS = 1_500;
/** Give up when nothing has gone up for this long. */
const NO_PROGRESS_MS = 10_000;

/** Sends a walk's waiting work and waits for it. Resolves with how much is left. */
export async function sendWaitingWork(walkthroughId: string): Promise<number> {
  if (isDeviceWalkthrough(walkthroughId)) return 0;
  sendAllTypedNow(walkthroughId);
  const count = async () => Math.max(await countWaitingChanges(walkthroughId), savesInFlight(walkthroughId));
  let left = await count();
  const startedAt = Date.now();
  let progressAt = startedAt;
  let triedAgain = false;
  while (left > 0 && Date.now() - progressAt < NO_PROGRESS_MS) {
    if (navigator.onLine === false) return left;
    if (!triedAgain && Date.now() - startedAt >= TRY_AGAIN_AFTER_MS) {
      triedAgain = true;
      tryAgain(walkthroughId);
    }
    await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
    const now = await count();
    if (now < left) progressAt = Date.now();
    left = now;
  }
  return left;
}

function tryAgain(walkthroughId: string) {
  if (isViewerOpen(walkthroughId)) {
    retryWaitingChanges();
    return;
  }
  // Sent from Home: no viewer is there to empty its outboxes.
  void import("@/lib/desktop/send-waiting")
    .then(({ sendWaiting }) => sendWaiting(walkthroughId))
    .catch(() => undefined);
}
