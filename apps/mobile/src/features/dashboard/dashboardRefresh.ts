import type { SyncOutboxResult } from "@/sync/syncQueue";

export const DASHBOARD_OFFLINE_MESSAGE =
  "Offline. Local capture remains queued.";

export const DASHBOARD_REFRESH_FAILED_MESSAGE =
  "Couldn't refresh. Showing saved walkthroughs.";

export const DASHBOARD_CACHE_UNAVAILABLE_MESSAGE =
  "Couldn't load saved walkthroughs.";

export const DASHBOARD_SYNC_FAILED_MESSAGE =
  "Couldn't sync queued changes. Showing saved walkthroughs.";

export const DASHBOARD_SESSION_CHANGED_MESSAGE =
  "Sync paused because the signed-in account changed.";

export const DASHBOARD_RETRYING_MESSAGE =
  "Some queued changes couldn't sync and remain queued to retry. Saved walkthroughs refreshed.";

export const DASHBOARD_RETRYING_SAVED_MESSAGE =
  "Some queued changes couldn't sync and remain queued to retry. Showing saved walkthroughs.";

export const DASHBOARD_DELAYED_MESSAGE =
  "Some queued changes are waiting to retry. Saved walkthroughs refreshed.";

export const DASHBOARD_NEEDS_ATTENTION_MESSAGE =
  "Some queued changes need attention. Saved walkthroughs refreshed.";

export type DashboardRefreshDependencies<Walkthrough> = {
  quietSuccess?: boolean;
  initialize: () => Promise<void>;
  listCachedWalkthroughs: (userId: string) => Promise<Walkthrough[]>;
  cacheRemoteWalkthroughs: (userId: string) => Promise<unknown>;
  syncOutbox: (userId: string) => Promise<SyncOutboxResult>;
  publishWalkthroughs: (walkthroughs: Walkthrough[]) => void;
};

export async function runDashboardRefresh<Walkthrough>(
  userId: string,
  dependencies: DashboardRefreshDependencies<Walkthrough>,
) {
  try {
    await dependencies.initialize();
    dependencies.publishWalkthroughs(
      await dependencies.listCachedWalkthroughs(userId),
    );
  } catch {
    return { message: DASHBOARD_CACHE_UNAVAILABLE_MESSAGE };
  }

  let result: SyncOutboxResult;
  try {
    result = await dependencies.syncOutbox(userId);
  } catch {
    return { message: DASHBOARD_SYNC_FAILED_MESSAGE };
  }
  if (result.outcome === "offline") {
    return { message: DASHBOARD_OFFLINE_MESSAGE };
  }
  if (result.outcome === "aborted") {
    return { message: DASHBOARD_SESSION_CHANGED_MESSAGE };
  }

  try {
    await dependencies.cacheRemoteWalkthroughs(userId);
    dependencies.publishWalkthroughs(
      await dependencies.listCachedWalkthroughs(userId),
    );
  } catch {
    return { message: syncResultMessage(result, false) };
  }

  const quiet = dependencies.quietSuccess && !result.failed && !result.delayed && !result.deadLettered;
  return { message: quiet ? "Up to date." : syncResultMessage(result, true) };
}

function syncResultMessage(result: SyncOutboxResult, remoteRefreshed: boolean) {
  if (result.deadLettered > 0) {
    return remoteRefreshed
      ? DASHBOARD_NEEDS_ATTENTION_MESSAGE
      : "Some queued changes need attention. Showing saved walkthroughs.";
  }
  if (result.failed > 0) {
    return remoteRefreshed
      ? DASHBOARD_RETRYING_MESSAGE
      : DASHBOARD_RETRYING_SAVED_MESSAGE;
  }
  if (result.delayed > 0) {
    return remoteRefreshed
      ? DASHBOARD_DELAYED_MESSAGE
      : "Some queued changes are waiting to retry. Showing saved walkthroughs.";
  }
  if (result.synced > 0) {
    const syncedMessage = `Synced ${result.synced} change${result.synced === 1 ? "" : "s"}.`;
    return remoteRefreshed
      ? syncedMessage
      : `${syncedMessage} ${DASHBOARD_REFRESH_FAILED_MESSAGE}`;
  }
  if (!remoteRefreshed) return DASHBOARD_REFRESH_FAILED_MESSAGE;
  return "Up to date.";
}

/** Settings sends the local queue but does not refresh the dashboard. */
export function settingsSyncMessage(result: SyncOutboxResult) {
  if (result.outcome === "offline") return "Offline. Changes stay on this device until it is back online.";
  if (result.outcome === "aborted") return DASHBOARD_SESSION_CHANGED_MESSAGE;
  if (result.deadLettered > 0) return "Some changes need attention before they can sync.";
  if (result.failed > 0) return "Some changes could not sync yet. They stay queued.";
  if (result.delayed > 0) return "Some changes are waiting to retry.";
  return `Up to date. ${result.synced} change${result.synced === 1 ? "" : "s"} sent.`;
}
