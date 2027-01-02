import { listNewWalks } from "@/lib/desktop/new-walk-list";
import { SERVER_ID } from "@/lib/send-from-home";
import { waitingWalks } from "@/lib/waiting-walks";

/** How many walks hold work on this device that the server doesn't have yet (Settings > Sync). */
export async function countWaitingWalks(): Promise<number> {
  const ids = new Set((await waitingWalks()).filter((id) => SERVER_ID.test(id)));
  const unsentNew = new Set(listNewWalks().map(({ id }) => id));
  for (const id of unsentNew) ids.add(id);
  if (ids.size === 0) return 0;
  // A walk can be named with nothing left to send, so count what is in it. The
  // viewer's outboxes are loaded only once something may wait.
  const { countUnsent } = await import("@/lib/desktop/send-waiting");
  const counts = await Promise.all([...ids].map(async (id) => unsentNew.has(id) || (await countUnsent(id)) > 0));
  return counts.filter(Boolean).length;
}

/** Asks everything that waits to go up now. */
export async function sendWaitingNow(): Promise<void> {
  const { retryWaitingChanges } = await import("@/components/viewer/use-sync-status");
  retryWaitingChanges();
}
