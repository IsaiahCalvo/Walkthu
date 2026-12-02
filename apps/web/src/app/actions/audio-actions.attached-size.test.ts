import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
const mockAudioInsertSingle = vi.fn();
const mockAudioUpdateResult = vi.fn();
const mockTranscriptSelectResult = vi.fn();
const mockAudioRangesUpdateResult = vi.fn();
const mockCreateSignedUploadUrl = vi.fn();
const mockStorageRemove = vi.fn();
const mockRpc = vi.fn();
const mockAdminRpc = vi.fn();
const audioBoundaryMocks = vi.hoisted(() => ({
  authorizeAudioUpload: vi.fn(),
  finalizeAudioUpload: vi.fn(),
  reservationMaybeSingle: vi.fn(),
  reservationUpdateResult: vi.fn(),
}));
const mockResolveWalkthroughAccess = vi.hoisted(() => vi.fn());

vi.mock("@/lib/walkthrough-access", () => ({
  resolveWalkthroughAccess: mockResolveWalkthroughAccess,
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
  query.then = (resolve: (value: unknown) => unknown) =>
    resolve(audioBoundaryMocks.reservationUpdateResult());
  return query;
}

function eqEqIsMaybeSingleChain() {
  const query = {
    eq: vi.fn(),
    is: vi.fn(),
    gte: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    maybeSingle: mockAudioMaybeSingle,
  };
  query.eq.mockImplementation(() => query);
  query.is.mockImplementation(() => query);
  query.gte.mockImplementation(() => query);
  query.order.mockImplementation(() => query);
  query.limit.mockImplementation(() => query);
  return query;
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
      insert: vi.fn(() => ({
        select: vi.fn(() => ({ single: mockAudioInsertSingle })),
      })),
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
    rpc: mockAdminRpc,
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
import { createWalkthroughRecordingUploadUrlAction } from "./audio-actions";

const requireUserMock = vi.mocked(requireUser);

// Codex on PR 603 (#598): a retry treated any audio already on the server as
// its own, and the device dropped a longer take. The refusal now says how
// big the attached copy is, so the device can tell.
describe("asking to upload a take that already has audio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "developer",
      billingPlanId: "developer",
    } as never);
    mockRpc.mockResolvedValue({ data: 0, error: null });
    mockAdminRpc.mockResolvedValue({ data: true, error: null });
    mockResolveWalkthroughAccess.mockResolvedValue({
      walkthroughId: "wt-1",
      actorId: "user-1",
      actorRole: "owner",
      canRead: true,
      canWrite: true,
      canManage: true,
    });
    mockAudioMaybeSingle.mockResolvedValue({
      data: {
        id: "rec-1",
        owner_id: "user-1",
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
        storage_path: "user-1/walkthroughs/wt-1/recording-uploads/rec-1.webm",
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

  function attachedRow() {
    mockAudioMaybeSingle.mockResolvedValue({
      data: {
        id: "rec-1",
        owner_id: "user-1",
        organization_id: null,
        walkthrough_id: "wt-1",
        storage_path: "user-1/walkthroughs/wt-1/recordings/rec-1.webm",
        client_id: "rec-1",
        version: 1,
        duration_ms: 1_000,
        started_at: "2026-07-10T20:00:00.000Z",
        ended_at: "2026-07-10T20:00:01.000Z",
      },
      error: null,
    });
  }

  it("reports the attached copy's size", async () => {
    attachedRow();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const result = await createWalkthroughRecordingUploadUrlAction({
      recordingId: "rec-1",
      mimeType: "audio/webm",
      sizeBytes: 480_044,
    });

    expect(result).toEqual({
      ok: false,
      reason: "Recording already has audio attached.",
      attachedStoragePath: "user-1/walkthroughs/wt-1/recordings/rec-1.webm",
      attachedSizeBytes: 1_024,
    });
  });

  it("says the size is unknown when no finished upload is on record", async () => {
    attachedRow();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    audioBoundaryMocks.reservationMaybeSingle.mockResolvedValue({ data: null, error: null });

    const result = await createWalkthroughRecordingUploadUrlAction({
      recordingId: "rec-1",
      mimeType: "audio/webm",
      sizeBytes: 480_044,
    });

    expect(result).toMatchObject({ ok: false, attachedSizeBytes: null });
  });
});
