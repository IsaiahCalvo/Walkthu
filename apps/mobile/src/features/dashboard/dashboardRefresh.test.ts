import { describe, expect, it, vi } from "vitest";
import {
  DASHBOARD_CACHE_UNAVAILABLE_MESSAGE,
  DASHBOARD_DELAYED_MESSAGE,
  DASHBOARD_NEEDS_ATTENTION_MESSAGE,
  DASHBOARD_OFFLINE_MESSAGE,
  DASHBOARD_RETRYING_MESSAGE,
  DASHBOARD_RETRYING_SAVED_MESSAGE,
  DASHBOARD_REFRESH_FAILED_MESSAGE,
  DASHBOARD_SESSION_CHANGED_MESSAGE,
  DASHBOARD_SYNC_FAILED_MESSAGE,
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
    syncOutbox: vi.fn(async () => ({
      synced: 0,
      failed: 0,
      delayed: 0,
      deadLettered: 0,
      outcome: "completed" as const,
      reason: null,
    })),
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
        return {
          synced: 0,
          failed: 0,
          delayed: 0,
          deadLettered: 0,
          outcome: "offline" as const,
          reason: "no_internet" as const,
        };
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
      syncOutbox: vi.fn(async () => ({
        synced: 0,
        failed: 0,
        delayed: 0,
        deadLettered: 0,
        outcome: "offline" as const,
        reason: "no_connection" as const,
      })),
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

  it("does not mislabel a session-change abort as offline", async () => {
    const deps = dependencies({
      syncOutbox: vi.fn(async () => ({
        synced: 0,
        failed: 0,
        delayed: 0,
        deadLettered: 0,
        outcome: "aborted" as const,
        reason: "session_changed" as const,
      })),
    });

    await expect(runDashboardRefresh("owner-1", deps)).resolves.toEqual({
      message: DASHBOARD_SESSION_CHANGED_MESSAGE,
    });
    expect(deps.cacheRemoteWalkthroughs).not.toHaveBeenCalled();
    expect(DASHBOARD_SESSION_CHANGED_MESSAGE).not.toContain("Offline");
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

  it("reports a successful replay when the following remote refresh fails", async () => {
    const deps = dependencies({
      syncOutbox: vi.fn(async () => ({
        synced: 1,
        failed: 0,
        delayed: 0,
        deadLettered: 0,
        outcome: "completed" as const,
        reason: null,
      })),
      cacheRemoteWalkthroughs: vi.fn(async () => {
        throw new Error("remote unavailable");
      }),
    });

    await expect(runDashboardRefresh("owner-1", deps)).resolves.toEqual({
      message:
        "Synced 1 change. Couldn't refresh. Showing saved walkthroughs.",
    });
  });

  it("keeps the displayed fallback after a post-cache read failure and recovers from that cache on retry", async () => {
    const saved = [{ id: "walkthrough-1", name: "Saved walkthrough" }];
    const fresh = [{ id: "walkthrough-1", name: "Fresh walkthrough" }];
    const deps = dependencies({
      listCachedWalkthroughs: vi
        .fn<() => Promise<Walkthrough[]>>()
        .mockResolvedValueOnce(saved)
        .mockRejectedValueOnce(new Error("transient SQLite read failure"))
        .mockResolvedValue(fresh),
    });

    await expect(runDashboardRefresh("owner-1", deps)).resolves.toEqual({
      message: DASHBOARD_REFRESH_FAILED_MESSAGE,
    });
    expect(deps.publishWalkthroughs).toHaveBeenCalledTimes(1);
    expect(deps.publishWalkthroughs).toHaveBeenLastCalledWith(saved);

    await runDashboardRefresh("owner-1", deps);
    expect(deps.publishWalkthroughs).toHaveBeenCalledWith(fresh);
  });

  it("does not claim saved walkthroughs exist when the local cache cannot load", async () => {
    const deps = dependencies({
      listCachedWalkthroughs: vi.fn(async () => {
        throw new Error("SQLite unavailable");
      }),
    });

    await expect(runDashboardRefresh("owner-1", deps)).resolves.toEqual({
      message: DASHBOARD_CACHE_UNAVAILABLE_MESSAGE,
    });
    expect(deps.publishWalkthroughs).not.toHaveBeenCalled();
    expect(deps.syncOutbox).not.toHaveBeenCalled();
    expect(deps.cacheRemoteWalkthroughs).not.toHaveBeenCalled();
  });

  it("distinguishes a sync exception after cached walkthroughs are shown", async () => {
    const deps = dependencies({
      syncOutbox: vi.fn(async () => {
        throw {
          message: "provider rejected request",
          details: "secret Supabase project details",
        };
      }),
    });

    await expect(runDashboardRefresh("owner-1", deps)).resolves.toEqual({
      message: DASHBOARD_SYNC_FAILED_MESSAGE,
    });
    expect(deps.publishWalkthroughs).toHaveBeenCalledTimes(1);
    expect(deps.cacheRemoteWalkthroughs).not.toHaveBeenCalled();
    expect(DASHBOARD_SYNC_FAILED_MESSAGE).not.toContain("Supabase");
  });

  it("reports both queued replay failure and remote refresh failure", async () => {
    const deps = dependencies({
      syncOutbox: vi.fn(async () => ({
        synced: 0,
        failed: 1,
        delayed: 0,
        deadLettered: 0,
        outcome: "completed" as const,
        reason: null,
      })),
      cacheRemoteWalkthroughs: vi.fn(async () => {
        throw new Error("remote unavailable");
      }),
    });

    await expect(runDashboardRefresh("owner-1", deps)).resolves.toEqual({
      message: DASHBOARD_RETRYING_SAVED_MESSAGE,
    });
    expect(deps.publishWalkthroughs).toHaveBeenCalledTimes(1);
  });

  it("refreshes remote data but reports queued replay failures honestly", async () => {
    const deps = dependencies({
      syncOutbox: vi.fn(async () => ({
        synced: 0,
        failed: 1,
        delayed: 0,
        deadLettered: 0,
        outcome: "completed" as const,
        reason: null,
      })),
    });

    await expect(runDashboardRefresh("owner-1", deps)).resolves.toEqual({
      message: DASHBOARD_RETRYING_MESSAGE,
    });
    expect(deps.cacheRemoteWalkthroughs).toHaveBeenCalledWith("owner-1");
    expect(DASHBOARD_RETRYING_MESSAGE).not.toContain("Synced 0");
  });

  it.each([
    {
      label: "delayed retry",
      result: { failed: 0, delayed: 1, deadLettered: 0 },
      message: DASHBOARD_DELAYED_MESSAGE,
    },
    {
      label: "dead-lettered change",
      result: { failed: 1, delayed: 0, deadLettered: 1 },
      message: DASHBOARD_NEEDS_ATTENTION_MESSAGE,
    },
  ])("reports a $label without hiding the remote refresh", async ({ result, message }) => {
    const deps = dependencies({
      syncOutbox: vi.fn(async () => ({
        synced: 0,
        outcome: "completed" as const,
        reason: null,
        ...result,
      })),
    });

    await expect(runDashboardRefresh("owner-1", deps)).resolves.toEqual({
      message,
    });
    expect(deps.cacheRemoteWalkthroughs).toHaveBeenCalledWith("owner-1");
    expect(message).not.toContain("Synced 0");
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
        if (!connected) {
          return {
            synced: 0,
            failed: 0,
            delayed: 0,
            deadLettered: 0,
            outcome: "offline" as const,
            reason: "no_connection" as const,
          };
        }
        queuedAudio.splice(0);
        return {
          synced: 1,
          failed: 0,
          delayed: 0,
          deadLettered: 0,
          outcome: "completed" as const,
          reason: null,
        };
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

    expect(online.message).toBe("Synced 1 change.");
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

it("only calls a manual sync up to date when nothing needs attention or awaits retry", async () => {
  const { settingsSyncMessage } = await import("./dashboardRefresh");
  const clean = { outcome: "completed", reason: null, synced: 1, failed: 0, delayed: 0, deadLettered: 0 } as const;
  expect(settingsSyncMessage(clean)).toBe("Up to date. 1 change sent.");
  expect(settingsSyncMessage({ ...clean, delayed: 1 })).toContain("retry");
  expect(settingsSyncMessage({ ...clean, failed: 1 })).toContain("could not sync");
  expect(settingsSyncMessage({ ...clean, deadLettered: 1 })).toContain("attention");
  expect(settingsSyncMessage({ ...clean, outcome: "aborted", reason: "session_changed" })).toContain("paused");
});

it("keeps background sync quiet while still reporting failed uploads", async () => {
  for (const failed of [0, 1]) {
    const result = await runDashboardRefresh("me", dependencies({
      quietSuccess: true,
      syncOutbox: async () => ({ outcome: "completed", synced: 3, delayed: 0, deadLettered: 0, failed, reason: null }),
    }));
    expect(result.message).toBe(failed ? DASHBOARD_RETRYING_MESSAGE : "Up to date.");
  }
});
