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
const audioBoundaryMocks = vi.hoisted(() => ({
  authorizeAudioUpload: vi.fn(),
  finalizeAudioUpload: vi.fn(),
  reservationMaybeSingle: vi.fn(),
  reservationUpdateResult: vi.fn(),
}));

function reservationQuery() {
  const query = {
    eq: vi.fn(),
    in: vi.fn(),
    maybeSingle: audioBoundaryMocks.reservationMaybeSingle,
    then: undefined as unknown,
  };
  query.eq.mockImplementation(() => query);
  query.in.mockImplementation(() => query);
  query.then = (
    resolve: (value: unknown) => unknown,
  ) => resolve(audioBoundaryMocks.reservationUpdateResult());
  return query;
}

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
    from: (table: string) =>
      table === "audio_upload_reservations"
        ? {
            select: () => reservationQuery(),
            update: () => reservationQuery(),
          }
        : mockFrom(table),
    storage: {
      from: mockStorageFrom,
    },
  })),
}));

vi.mock("@/lib/audio-upload-authorization", () => ({
  authorizeMobileAudioUpload: audioBoundaryMocks.authorizeAudioUpload,
}));

vi.mock("@/lib/audio-upload-finalization", () => ({
  audioUploadStoragePath: (input: {
    userId: string;
    walkthroughId: string;
    recordingId: string;
    contentType: string;
  }) => {
    const extension = input.contentType === "audio/webm" ? "webm" : "m4a";
    return `${input.userId}/walkthroughs/${input.walkthroughId}/recording-uploads/${input.recordingId}.${extension}`;
  },
  finalizeMobileAudioUpload: audioBoundaryMocks.finalizeAudioUpload,
}));

vi.mock("@/lib/supabase-audio-upload-finalization", () => ({
  createSupabaseAudioFinalizationBoundary: vi.fn(() => ({})),
  createSupabaseAudioUploadAuthorizationBoundary: vi.fn(() => ({})),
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
        organization_id: null,
        walkthrough_id: "wt-1",
        storage_path: null,
        client_id: "rec-1",
        version: 1,
        duration_ms: 1_000,
        started_at: "2026-07-10T20:00:00.000Z",
        ended_at: "2026-07-10T20:00:01.000Z",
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
    audioBoundaryMocks.authorizeAudioUpload.mockResolvedValue({
      ok: true,
      storagePath: "user-1/walkthroughs/wt-1/recording-uploads/rec-1.webm",
      uploadRequired: true,
      uploadToken: "signed-tus-token",
      signedUploadUrl: "https://signed-upload.example/upload?token=secret",
      reservationExpiresAt: "2026-07-11T22:00:00.000Z",
    });
    audioBoundaryMocks.finalizeAudioUpload.mockResolvedValue({
      ok: true,
      idempotent: false,
      storagePath: "user-1/walkthroughs/wt-1/recordings/rec-1.webm",
      sizeBytes: 1_024,
      mimeType: "audio/webm",
    });
    audioBoundaryMocks.reservationMaybeSingle.mockResolvedValue({
      data: {
        storage_path:
          "user-1/walkthroughs/wt-1/recording-uploads/rec-1.webm",
        content_type: "audio/webm",
        expected_size_bytes: 1_024,
      },
      error: null,
    });
    audioBoundaryMocks.reservationUpdateResult.mockResolvedValue({
      data: null,
      error: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emits a structured upload-authorization failure without returning provider details", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    audioBoundaryMocks.authorizeAudioUpload.mockResolvedValueOnce({
      ok: false,
      code: "storage_unavailable",
      reason: "Audio upload authorization is temporarily unavailable.",
      status: 503,
      diagnostic: {
        stage: "authorization",
        cause: "storage_unavailable",
      },
    });

    const result = await createWalkthroughRecordingUploadUrlAction({
      recordingId: "rec-1",
      mimeType: "audio/webm;codecs=opus",
      sizeBytes: 1024,
    });

    expect(result).toEqual({
      ok: false,
      reason: "Audio upload authorization is temporarily unavailable.",
    });
    const event = consoleError.mock.calls[0]?.[0];
    expect(event).toMatchObject({
      name: OBSERVABILITY_EVENTS.audioUploadUrlFailed,
      severity: "error",
      context: {
        userId: "user-1",
        workflowId: "rec-1",
        walkthroughId: "wt-1",
      },
      metadata: {
        reason: "storage_unavailable",
        stage: "authorization",
        cause: "storage_unavailable",
      },
    });
    expect(JSON.stringify(event)).not.toContain("token");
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
      uploadRequired: true,
      uploadUrl: "https://signed-upload.example/upload?token=secret",
      storagePath: "user-1/walkthroughs/wt-1/recording-uploads/rec-1.webm",
      mimeType: "audio/webm",
    });
    expect(audioBoundaryMocks.authorizeAudioUpload).toHaveBeenCalledWith(
      expect.objectContaining({
        storagePath:
          "user-1/walkthroughs/wt-1/recording-uploads/rec-1.webm",
        fileSizeBytes: 1024,
      }),
      expect.any(Object),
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

  it("returns authoritative reservation quota denial before signing upload bytes", async () => {
    requireUserMock.mockResolvedValueOnce({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "free",
      billingPlanId: "free",
    } as never);
    audioBoundaryMocks.authorizeAudioUpload.mockResolvedValueOnce({
      ok: false,
      code: "quota_exceeded",
      reason: "This upload would exceed the storage limit for this workspace.",
      status: 422,
      diagnostic: { stage: "authorization", cause: "object_rejected" },
    });

    const result = await createWalkthroughRecordingUploadUrlAction({
      recordingId: "rec-1",
      mimeType: "audio/webm",
      sizeBytes: 1024,
    });

    expect(result).toEqual({
      ok: false,
      reason: "This upload would exceed the storage limit for this workspace.",
    });
    expect(audioBoundaryMocks.authorizeAudioUpload).toHaveBeenCalledTimes(1);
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
    audioBoundaryMocks.reservationMaybeSingle.mockResolvedValueOnce({
      data: null,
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
