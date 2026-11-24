import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(), setItem: vi.fn() },
}));
vi.mock("@/lib/env", () => ({ mobileAppUrl: () => "https://app.example" }));

import {
  flushRecordingTraces,
  keepRecordingTrace,
  listRecordingTraces,
  mobileDeviceLabel,
  mobileRecordingDeviceId,
  type RecordingTrace,
} from "./recordingTraces";

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: async (key: string) => items.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      items.set(key, value);
    },
  };
}

const NOW = Date.parse("2026-11-24T02:00:00.000Z");

function trace(recordingId: string, keptAt = "2026-11-24T01:00:00.000Z"): RecordingTrace {
  return {
    recordingId,
    walkthroughId: "walk-1",
    deviceId: "app-1",
    deviceLabel: "Walkthru app on iPhone",
    levelProfile: { stepMs: 1000, levels: [40, 60] },
    keptAt,
  };
}

function replies(statuses: Record<string, number | "offline">) {
  return vi.fn(async (url: string) => {
    const id = /recordings\/([^/]+)\/device-trace/.exec(url)?.[1] ?? "";
    const status = statuses[id];
    if (status === "offline") throw new TypeError("Network request failed");
    return new Response("{}", { status: status ?? 200 });
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe("recording traces on the phone", () => {
  it("names the phone in plain words", () => {
    expect(mobileDeviceLabel({ os: "ios" })).toBe("Walkthru app on iPhone");
    expect(mobileDeviceLabel({ os: "ios", isPad: true })).toBe("Walkthru app on iPad");
    expect(mobileDeviceLabel({ os: "android" })).toBe("Walkthru app on Android");
  });

  it("keeps one device id", async () => {
    const storage = memoryStorage();
    const first = await mobileRecordingDeviceId(storage);
    expect(first).toMatch(/^app-/);
    expect(await mobileRecordingDeviceId(storage)).toBe(first);
  });

  it("keeps one trace per recording", async () => {
    const storage = memoryStorage();
    await keepRecordingTrace(trace("a"), storage);
    await keepRecordingTrace({ ...trace("a"), deviceLabel: "Walkthru app on iPad" }, storage);
    await keepRecordingTrace(trace("b"), storage);
    const kept = await listRecordingTraces(storage);
    expect(kept.map((t) => [t.recordingId, t.deviceLabel])).toEqual([
      ["a", "Walkthru app on iPad"],
      ["b", "Walkthru app on iPhone"],
    ]);
  });

  it("sends only traces whose audio synced, and keeps what the server couldn't take", async () => {
    const storage = memoryStorage();
    for (const id of ["synced", "waiting", "offline", "old-db", "bad", "lost"]) {
      await keepRecordingTrace(trace(id), storage);
    }
    await keepRecordingTrace(trace("gone", "2026-10-01T00:00:00.000Z"), storage);
    const fetchImpl = replies({ offline: "offline", "old-db": 503, bad: 400, lost: 404, gone: 404 });

    const result = await flushRecordingTraces({
      accessToken: "token",
      isUploaded: async (id) => id !== "waiting",
      storage,
      fetchImpl,
      now: NOW,
    });

    expect(result).toEqual({ sent: 1, kept: 4 });
    expect((await listRecordingTraces(storage)).map((t) => t.recordingId)).toEqual([
      "waiting",
      "offline",
      "old-db",
      "lost",
    ]);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://app.example/api/walkthroughs/walk-1/recordings/synced/device-trace");
    expect(init.headers).toMatchObject({ authorization: "Bearer token" });
    expect(JSON.parse(String(init.body))).toEqual({
      deviceId: "app-1",
      deviceLabel: "Walkthru app on iPhone",
      pauseSpans: [],
      levelProfile: { stepMs: 1000, levels: [40, 60] },
    });
    expect(fetchImpl.mock.calls.some(([u]) => String(u).includes("/waiting/"))).toBe(false);
  });

  it("does nothing with no traces", async () => {
    const fetchImpl = replies({});
    expect(
      await flushRecordingTraces({
        accessToken: "token",
        isUploaded: async () => true,
        storage: memoryStorage(),
        fetchImpl,
      }),
    ).toEqual({ sent: 0, kept: 0 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
