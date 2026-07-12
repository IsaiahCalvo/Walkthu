import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OBSERVABILITY_EVENTS, OBSERVABILITY_REDACTION } from "@/lib/observability";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({
    id: "user-1",
    email: "owner@example.com",
    accountPlan: "developer",
    billingPlanId: "developer",
  })),
}));

const mockAudioMaybeSingle = vi.fn();
const mockAudioUpdateResult = vi.fn();
const mockTranscriptSelectResult = vi.fn();
const mockAudioRangesUpdateResult = vi.fn();
const mockCreateSignedUploadUrl = vi.fn();
const mockStorageRemove = vi.fn();
const mockRpc = vi.fn();

function eqEqIsMaybeSingleChain() {
  return {
    eq: () => ({
      eq: () => ({
        is: () => ({
          maybeSingle: mockAudioMaybeSingle,
        }),
      }),
    }),
  };
}

function eqEqUpdateChain(result: () => Promise<unknown>) {
  return {
    eq: () => ({
      eq: () => result(),
    }),
  };
}

function transcriptSelectChain() {
  return {
    eq: () => ({
      eq: () => ({
        is: () => mockTranscriptSelectResult(),
      }),
    }),
  };
}

const mockFrom = vi.fn((table: string) => {
  if (table === "audio_recordings") {
    return {
      select: vi.fn(() => eqEqIsMaybeSingleChain()),
      update: vi.fn(() => eqEqUpdateChain(mockAudioUpdateResult)),
    };
  }

  if (table === "transcripts") {
    return {
      select: vi.fn(() => transcriptSelectChain()),
      update: vi.fn(() => ({
        in: () => ({
          eq: () => Promise.resolve({ error: null }),
        }),
      })),
    };
  }

  if (table === "audio_ranges") {
    return {
      update: vi.fn(() => eqEqUpdateChain(mockAudioRangesUpdateResult)),
    };
  }

  return {
    update: vi.fn(() => ({
      in: () => ({
        eq: () => Promise.resolve({ error: null }),
      }),
    })),
  };
});

const mockStorageFrom = vi.fn(() => ({
  createSignedUploadUrl: mockCreateSignedUploadUrl,
  remove: mockStorageRemove,
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
    rpc: mockRpc,
    storage: {
      from: mockStorageFrom,
    },
  })),
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(() => ({
    from: mockFrom,
    storage: {
      from: mockStorageFrom,
    },
  })),
}));

import { requireUser } from "@/lib/auth";
import {
  attachWalkthroughRecordingStoragePathAction,
  createWalkthroughRecordingUploadUrlAction,
  deleteWalkthroughRecordingAction,
} from "./audio-actions";

const requireUserMock = vi.mocked(requireUser);

describe("audio action observability", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "developer",
      billingPlanId: "developer",
    } as never);
    mockRpc.mockResolvedValue({ data: 0, error: null });
    mockAudioMaybeSingle.mockResolvedValue({
      data: {
        id: "rec-1",
        walkthrough_id: "wt-1",
        storage_path: null,
      },
      error: null,
    });
    mockAudioUpdateResult.mockResolvedValue({ error: null });
    mockTranscriptSelectResult.mockResolvedValue({ data: [], error: null });
    mockAudioRangesUpdateResult.mockResolvedValue({ error: null });
    mockCreateSignedUploadUrl.mockResolvedValue({
      data: { signedUrl: "https://signed-upload.example/upload?token=secret" },
      error: null,
    });
    mockStorageRemove.mockResolvedValue({ data: [], error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emits a redacted upload-url failure without changing the action result", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const signError = new Error(
      "sign failed https://example.supabase.co/storage/v1/object/sign/audio.wav?token=secret-token",
    );
    mockCreateSignedUploadUrl.mockResolvedValueOnce({
      data: null,
      error: signError,
    });

    const result = await createWalkthroughRecordingUploadUrlAction({
      recordingId: "rec-1",
      mimeType: "audio/webm;codecs=opus",
      sizeBytes: 1024,
    });

    expect(result).toEqual({ ok: false, reason: signError.message });
    const event = consoleError.mock.calls[0]?.[0];
    expect(event).toMatchObject({
      name: OBSERVABILITY_EVENTS.audioUploadUrlFailed,
      severity: "error",
      context: {
        userId: "user-1",
        workflowId: "rec-1",
        walkthroughId: "wt-1",
      },
      error: {
        message: `sign failed ${OBSERVABILITY_REDACTION.signedUrl}`,
      },
    });
  });

  it("emits upload-url success without logging signed URLs", async () => {
    const consoleInfo = vi
      .spyOn(console, "info")
      .mockImplementation(() => undefined);

    const result = await createWalkthroughRecordingUploadUrlAction({
      recordingId: "rec-1",
      mimeType: "audio/webm",
      sizeBytes: 1024,
    });

    expect(result).toEqual({
      ok: true,
      uploadUrl: "https://signed-upload.example/upload?token=secret",
      storagePath: "user-1/walkthroughs/wt-1/recording-uploads/rec-1.webm",
      mimeType: "audio/webm",
    });
    expect(mockCreateSignedUploadUrl).toHaveBeenCalledWith(
      "user-1/walkthroughs/wt-1/recording-uploads/rec-1.webm",
    );
    const event = consoleInfo.mock.calls[0]?.[0];
    expect(event).toMatchObject({
      name: OBSERVABILITY_EVENTS.audioUploadUrlCreated,
      metadata: {
        bucket: "walkthrough-assets",
        mimeType: "audio/webm",
        sizeBytes: 1024,
      },
    });
    expect(JSON.stringify(event)).not.toContain("signed-upload.example");
  });

  it("blocks recording upload before DB lookup when aggregate storage usage exceeds plan quota", async () => {
    requireUserMock.mockResolvedValueOnce({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "free",
      billingPlanId: "free",
    } as never);
    mockRpc.mockResolvedValueOnce({
      data: 2 * 1024 * 1024 * 1024 - 512,
      error: null,
    });

    const result = await createWalkthroughRecordingUploadUrlAction({
      recordingId: "rec-1",
      mimeType: "audio/webm",
      sizeBytes: 1024,
    });

    expect(result).toEqual({
      ok: false,
      reason: "This upload would exceed the 2 GB storage limit for your plan.",
    });
    expect(mockRpc).toHaveBeenCalledWith("get_walkthrough_storage_usage_bytes");
    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockStorageFrom).not.toHaveBeenCalled();
  });

  it("emits an attach denial event without mutating the recording", async () => {
    const consoleWarn = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);

    const result = await attachWalkthroughRecordingStoragePathAction({
      recordingId: "rec-1",
      storagePath: "user-1/walkthroughs/other/recordings/rec-1.webm",
    });

    expect(result).toEqual({
      ok: false,
      reason: "Storage path does not match recording.",
    });
    expect(mockAudioUpdateResult).not.toHaveBeenCalled();
    expect(consoleWarn.mock.calls[0]?.[0]).toMatchObject({
      name: OBSERVABILITY_EVENTS.audioStorageAttachFailed,
      severity: "warn",
      metadata: { reason: "path_mismatch" },
    });
  });

  it("rejects a suffix-modified staging path before server promotion", async () => {
    const result = await attachWalkthroughRecordingStoragePathAction({
      recordingId: "rec-1",
      storagePath:
        "user-1/walkthroughs/wt-1/recording-uploads/rec-1.webm.modified",
    });

    expect(result).toEqual({
      ok: false,
      reason: "Storage path does not match recording.",
    });
    expect(mockAudioUpdateResult).not.toHaveBeenCalled();
  });

  it("keeps delete success when storage cleanup fails and emits a redacted cleanup event", async () => {
    const consoleWarn = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    const consoleInfo = vi
      .spyOn(console, "info")
      .mockImplementation(() => undefined);
    mockAudioMaybeSingle.mockResolvedValueOnce({
      data: {
        id: "rec-1",
        storage_path: "user-1/walkthroughs/wt-1/recordings/rec-1.webm",
      },
      error: null,
    });
    mockStorageRemove.mockResolvedValueOnce({
      data: null,
      error: new Error(
        "remove failed https://example.supabase.co/storage/v1/object/sign/audio.wav?token=secret-token",
      ),
    });

    const result = await deleteWalkthroughRecordingAction({
      recordingId: "rec-1",
    });

    expect(result).toEqual({ ok: true });
    expect(consoleWarn.mock.calls[0]?.[0]).toMatchObject({
      name: OBSERVABILITY_EVENTS.storageCleanupFailed,
      severity: "warn",
      metadata: {
        bucket: "walkthrough-assets",
        domain: "audio_recordings",
      },
      error: {
        message: `remove failed ${OBSERVABILITY_REDACTION.signedUrl}`,
      },
    });
    expect(consoleInfo.mock.calls.at(-1)?.[0]).toMatchObject({
      name: OBSERVABILITY_EVENTS.audioRecordingDeleted,
      severity: "info",
      metadata: {
        hadStoragePath: true,
        transcriptCount: 0,
      },
    });
  });
});
