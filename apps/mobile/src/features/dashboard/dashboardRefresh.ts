export const DASHBOARD_OFFLINE_MESSAGE =
  "Offline. Local capture remains queued.";

export const DASHBOARD_REFRESH_FAILED_MESSAGE =
  "Couldn't refresh. Showing saved walkthroughs.";

type DashboardSyncResult = {
  synced: number;
  skipped: boolean;
};

export type DashboardRefreshDependencies<Walkthrough> = {
  initialize: () => Promise<void>;
  listCachedWalkthroughs: (userId: string) => Promise<Walkthrough[]>;
  cacheRemoteWalkthroughs: (userId: string) => Promise<unknown>;
  syncOutbox: (userId: string) => Promise<DashboardSyncResult>;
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

    const result = await dependencies.syncOutbox(userId);
    if (result.skipped) {
      return { message: DASHBOARD_OFFLINE_MESSAGE };
    }

    await dependencies.cacheRemoteWalkthroughs(userId);
    dependencies.publishWalkthroughs(
      await dependencies.listCachedWalkthroughs(userId),
    );
    return { message: `Synced ${result.synced} queued change(s).` };
  } catch {
    return { message: DASHBOARD_REFRESH_FAILED_MESSAGE };
  }
}
