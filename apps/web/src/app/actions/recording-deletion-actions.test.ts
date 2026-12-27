import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  userRpc: vi.fn(),
  adminRpc: vi.fn(),
  authorize: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => {
    const row = { data: { id: "rec-1", storage_path: "a.webm" }, error: null };
    const query = { select: () => query, eq: () => query, is: () => query, maybeSingle: async () => row };
    return { from: () => query };
  }),
}));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(() => ({ rpc: mocks.adminRpc })),
}));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: mocks.authorize,
}));

import {
  listDeletedWalkthroughRecordingsAction,
  restoreWalkthroughRecordingAction,
} from "./recording-deletion-actions";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.authorize.mockResolvedValue({ canWrite: true });
  mocks.adminRpc.mockResolvedValue({ data: true, error: null });
});

describe("recently deleted recordings", () => {
  it("maps the database rows and drops unknown modes", async () => {
    mocks.adminRpc.mockResolvedValue({
      data: [
        {
          recording_id: "rec-1",
          started_at: "2026-11-01T10:00:00Z",
          duration_ms: 60000,
          deleted_at: "2026-11-12T10:00:00Z",
          deletion_mode: "audio_only",
          restorable_until: "2026-12-12T10:00:00Z",
          restorable: true,
        },
        {
          recording_id: "rec-2",
          started_at: null,
          duration_ms: null,
          deleted_at: "2026-11-12T10:00:00Z",
          deletion_mode: "mystery",
          restorable_until: "2026-12-12T10:00:00Z",
          restorable: true,
        },
      ],
      error: null,
    });

    const result = await listDeletedWalkthroughRecordingsAction({
      walkthroughId: "wt-1",
    });

    expect(mocks.authorize).toHaveBeenCalledWith(
      expect.objectContaining({ walkthroughId: "wt-1", permission: "read" }),
    );
    expect(mocks.adminRpc).toHaveBeenCalledWith(
      "list_walkthrough_deleted_recordings",
      { p_walkthrough_id: "wt-1" },
    );
    expect(result).toEqual({
      ok: true,
      recordings: [
        {
          recordingId: "rec-1",
          startedAt: "2026-11-01T10:00:00Z",
          durationMs: 60000,
          deletedAt: "2026-11-12T10:00:00Z",
          mode: "audio_only",
          restorableUntil: "2026-12-12T10:00:00Z",
          restorable: true,
        },
      ],
    });
  });

  it("refuses the list without read access", async () => {
    mocks.authorize.mockResolvedValue(null);

    const result = await listDeletedWalkthroughRecordingsAction({
      walkthroughId: "wt-1",
    });

    expect(result).toEqual({
      ok: false,
      reason: "Could not load deleted recordings.",
    });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("restores through the trusted database function", async () => {
    const result = await restoreWalkthroughRecordingAction({
      walkthroughId: "wt-1",
      recordingId: "rec-1",
    });

    expect(result).toEqual({ ok: true, recording: { id: "rec-1", storage_path: "a.webm" } });
    expect(mocks.adminRpc).toHaveBeenCalledWith(
      "restore_audio_recording_deletion",
      { p_recording_id: "rec-1", p_actor_id: "user-1", p_walkthrough_id: "wt-1" },
    );
  });

  it("refuses restore without write access", async () => {
    mocks.authorize.mockResolvedValue(null);

    const result = await restoreWalkthroughRecordingAction({
      walkthroughId: "wt-1",
      recordingId: "rec-1",
    });

    expect(result).toEqual({
      ok: false,
      reason: "This recording can no longer be restored.",
    });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("says so plainly when the undo window has passed", async () => {
    mocks.adminRpc.mockResolvedValue({ data: false, error: null });

    const result = await restoreWalkthroughRecordingAction({
      walkthroughId: "wt-1",
      recordingId: "rec-1",
    });

    expect(result).toEqual({
      ok: false,
      reason: "This recording can no longer be restored.",
    });
  });
});
