import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(async () => ({ id: "me" })) }));

const mocks = vi.hoisted(() => ({
  live: vi.fn(),
  insert: vi.fn(),
  legacyStart: vi.fn(),
  update: vi.fn(),
  lookup: vi.fn(),
}));

vi.mock("@/lib/device-recordings", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/device-recordings")>()),
  listLiveDeviceRecordings: mocks.live,
}));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: vi.fn(async () => ({
    walkthroughId: "walk-1",
    organizationId: null,
  })),
}));
vi.mock("@/lib/stale-recordings", () => ({ endStaleRecordings: vi.fn(async () => 0) }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn(() => ({})) }));
vi.mock("./audio-actions", () => ({ startWalkthroughRecordingAction: mocks.legacyStart }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: () => {
      const chain = {
        insert: (row: unknown) => Promise.resolve(mocks.insert(row)),
        update: (row: unknown) => {
          mocks.update(row);
          const updateChain = { eq: () => updateChain, then: (resolve: (v: unknown) => void) => resolve({ error: null }) };
          return updateChain;
        },
        select: () => chain,
        eq: () => chain,
        is: () => chain,
        maybeSingle: () => Promise.resolve(mocks.lookup()),
      };
      return chain;
    },
  })),
}));

import {
  saveRecordingDeviceTraceAction,
  startDeviceRecordingAction,
} from "./multi-device-recording-actions";

const START = { walkthroughId: "walk-1", deviceId: "ipad", deviceLabel: "Safari on iPad" };
const row = (id: string, device: string | null, owner = "me") => ({
  id,
  owner_id: owner,
  started_at: "2026-11-23T15:00:00.000Z",
  paused_at: null,
  device_id: device,
  device_label: device ? `Device ${device}` : null,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.insert.mockReturnValue({ error: null });
});

describe("startDeviceRecordingAction", () => {
  it("joins a walk another of my devices is recording", async () => {
    mocks.live.mockResolvedValue([row("phone-rec", "phone")]);
    const result = await startDeviceRecordingAction(START);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.recordingId).not.toBe("phone-rec");
    expect(result.otherDevices).toEqual([
      expect.objectContaining({ recordingId: "phone-rec", label: "Device phone" }),
    ]);
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ device_id: "ipad", device_label: "Safari on iPad" }),
    );
  });

  it("returns this device's own open recording on a repeat press", async () => {
    mocks.live.mockResolvedValue([row("ipad-rec", "ipad"), row("phone-rec", "phone")]);
    const result = await startDeviceRecordingAction(START);
    expect(result).toEqual({
      ok: true,
      recordingId: "ipad-rec",
      otherDevices: [expect.objectContaining({ recordingId: "phone-rec" })],
    });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("still stops at another person's live recording", async () => {
    mocks.live.mockResolvedValue([row("theirs", "x", "someone-else")]);
    const result = await startDeviceRecordingAction(START);
    expect(result.ok).toBe(false);
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("falls back to one recording per walk before the database has device columns", async () => {
    mocks.live.mockResolvedValue("unavailable");
    mocks.legacyStart.mockResolvedValue({ ok: true, recordingId: "legacy" });
    expect(await startDeviceRecordingAction(START)).toEqual({
      ok: true,
      recordingId: "legacy",
      otherDevices: [],
    });
  });

  it("takes what is there after a race on the unique rule", async () => {
    mocks.live
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([row("ipad-rec", "ipad")]);
    mocks.insert.mockReturnValue({ error: { code: "23505" } });
    const result = await startDeviceRecordingAction(START);
    expect(result).toEqual({ ok: true, recordingId: "ipad-rec", otherDevices: [] });
  });
});

describe("saveRecordingDeviceTraceAction", () => {
  it("saves a checked trace", async () => {
    mocks.lookup.mockReturnValue({ data: { id: "r", walkthrough_id: "walk-1" }, error: null });
    const result = await saveRecordingDeviceTraceAction({
      recordingId: "r",
      pauseSpans: [{ offsetMs: 1000, ms: 2000 }],
      levelProfile: { stepMs: 1000, levels: [20, 30] },
    });
    expect(result).toEqual({ ok: true });
    expect(mocks.update).toHaveBeenCalledWith({
      pause_spans: [{ offsetMs: 1000, ms: 2000 }],
      level_profile: { stepMs: 1000, levels: [20, 30] },
    });
  });

  it("refuses a bad trace without touching the row", async () => {
    const result = await saveRecordingDeviceTraceAction({
      recordingId: "r",
      pauseSpans: [{ offsetMs: -5, ms: 1 }],
      levelProfile: null,
    });
    expect(result.ok).toBe(false);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
