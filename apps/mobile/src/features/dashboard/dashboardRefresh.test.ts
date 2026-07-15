import { describe, expect, it, vi } from "vitest";
import {
  DASHBOARD_OFFLINE_MESSAGE,
  DASHBOARD_REFRESH_FAILED_MESSAGE,
  runDashboardRefresh,
  type DashboardRefreshDependencies,
} from "./dashboardRefresh";

type Walkthrough = { id: string; name: string };

function dependencies(
  overrides: Partial<DashboardRefreshDependencies<Walkthrough>> = {},
) {
  return {
    initialize: vi.fn(async () => undefined),
    listCachedWalkthroughs: vi.fn(async () => [
      { id: "walkthrough-1", name: "Saved walkthrough" },
    ]),
    cacheRemoteWalkthroughs: vi.fn(async () => ({ cached: 1 })),
    syncOutbox: vi.fn(async () => ({ synced: 0, skipped: false })),
    publishWalkthroughs: vi.fn(),
    ...overrides,
  } satisfies DashboardRefreshDependencies<Walkthrough>;
}

describe("dashboard refresh", () => {
  it("loads cached walkthroughs and classifies airplane mode before remote refresh", async () => {
    const calls: string[] = [];
    const deps = dependencies({
      initialize: vi.fn(async () => {
        calls.push("initialize");
      }),
      listCachedWalkthroughs: vi.fn(async () => {
        calls.push("list-cached");
        return [{ id: "walkthrough-1", name: "Saved walkthrough" }];
      }),
      syncOutbox: vi.fn(async () => {
        calls.push("sync");
        return { synced: 0, skipped: true };
      }),
      cacheRemoteWalkthroughs: vi.fn(async () => {
        calls.push("remote");
        throw {
          message: "TypeError: Network request failed",
          details: "PostgREST connection unavailable",
        };
      }),
      publishWalkthroughs: vi.fn(() => {
        calls.push("publish");
      }),
    });

    await expect(runDashboardRefresh("owner-1", deps)).resolves.toEqual({
      message: DASHBOARD_OFFLINE_MESSAGE,
    });
    expect(calls).toEqual(["initialize", "list-cached", "publish", "sync"]);
    expect(deps.cacheRemoteWalkthroughs).not.toHaveBeenCalled();
    expect(deps.publishWalkthroughs).toHaveBeenCalledWith([
      { id: "walkthrough-1", name: "Saved walkthrough" },
    ]);
  });

  it("retains cached walkthroughs and durable queued audio on offline pull-to-refresh", async () => {
    const queuedAudio = [{ id: "audio-1", state: "pending" }];
    const deps = dependencies({
      syncOutbox: vi.fn(async () => ({ synced: 0, skipped: true })),
      cacheRemoteWalkthroughs: vi.fn(async () => {
        queuedAudio.splice(0);
      }),
    });

    const result = await runDashboardRefresh("owner-1", deps);

    expect(result.message).toBe(DASHBOARD_OFFLINE_MESSAGE);
    expect(deps.publishWalkthroughs).toHaveBeenCalledWith([
      { id: "walkthrough-1", name: "Saved walkthrough" },
    ]);
    expect(queuedAudio).toEqual([{ id: "audio-1", state: "pending" }]);
    expect(deps.cacheRemoteWalkthroughs).not.toHaveBeenCalled();
  });

  it("normalizes non-Error PostgREST failures without exposing provider details", async () => {
    const deps = dependencies({
      cacheRemoteWalkthroughs: vi.fn(async () => {
        throw {
          code: "PGRST301",
          message: "JWT expired for project abcdef",
          details: "provider-internal detail",
        };
      }),
    });

    await expect(runDashboardRefresh("owner-1", deps)).resolves.toEqual({
      message: DASHBOARD_REFRESH_FAILED_MESSAGE,
    });
    expect(deps.syncOutbox).toHaveBeenCalledTimes(1);
    expect(deps.publishWalkthroughs).toHaveBeenCalledWith([
      { id: "walkthrough-1", name: "Saved walkthrough" },
    ]);
  });

  it("replays queued work before refreshing remote data after reconnect", async () => {
    let connected = false;
    let cached = [{ id: "walkthrough-1", name: "Saved walkthrough" }];
    const queuedAudio = [{ id: "audio-1", state: "pending" }];
    const calls: string[] = [];
    const deps = dependencies({
      listCachedWalkthroughs: vi.fn(async () => {
        calls.push("list-cached");
        return cached;
      }),
      syncOutbox: vi.fn(async () => {
        calls.push("sync");
        if (!connected) return { synced: 0, skipped: true };
        queuedAudio.splice(0);
        return { synced: 1, skipped: false };
      }),
      cacheRemoteWalkthroughs: vi.fn(async () => {
        calls.push("remote");
        cached = [{ id: "walkthrough-1", name: "Fresh walkthrough" }];
      }),
      publishWalkthroughs: vi.fn(() => {
        calls.push("publish");
      }),
    });

    const offline = await runDashboardRefresh("owner-1", deps);
    expect(offline.message).toBe(DASHBOARD_OFFLINE_MESSAGE);
    expect(queuedAudio).toHaveLength(1);

    connected = true;
    calls.splice(0);
    const online = await runDashboardRefresh("owner-1", deps);

    expect(online.message).toBe("Synced 1 queued change(s).");
    expect(calls).toEqual([
      "list-cached",
      "publish",
      "sync",
      "remote",
      "list-cached",
      "publish",
    ]);
    expect(queuedAudio).toHaveLength(0);
    expect(deps.publishWalkthroughs).toHaveBeenLastCalledWith([
      { id: "walkthrough-1", name: "Fresh walkthrough" },
    ]);
  });
});
