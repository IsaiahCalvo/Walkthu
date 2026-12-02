import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OBSERVABILITY_EVENTS } from "@/lib/observability";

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
import {
  attachWalkthroughRecordingStoragePathAction,
  createWalkthroughRecordingUploadUrlAction,
  deleteWalkthroughRecordingAction,
  startWalkthroughRecordingAction,
} from "./audio-actions";

const requireUserMock = vi.mocked(requireUser);


// #597: Start on a second screen handed back the open take as if it were
// new, so that screen opened its own mic on it. The reply now says the take
// was already open, with when it started.
describe("a Start that finds the person's take already open", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAudioMaybeSingle.mockReset();
    mockAudioInsertSingle.mockReset();
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "developer",
      billingPlanId: "developer",
    } as never);
    mockResolveWalkthroughAccess.mockResolvedValue({
      walkthroughId: "wt-1",
      actorId: "user-1",
      actorRole: "member",
      canRead: true,
      canWrite: true,
      canManage: false,
    });
    mockAudioMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockAudioInsertSingle.mockResolvedValue({
      data: { id: "rec-new" },
      error: null,
    });
  });


  it("says the take was already open, with when it started", async () => {
    mockAudioMaybeSingle.mockResolvedValue({
      data: { id: "rec-1", owner_id: "user-1", started_at: "2026-12-02T10:00:00.000Z" },
      error: null,
    });

    await expect(
      startWalkthroughRecordingAction({ walkthroughId: "wt-1" }),
    ).resolves.toEqual({
      ok: true,
      recordingId: "rec-1",
      existingStartedAt: "2026-12-02T10:00:00.000Z",
    });
  });

  it("leaves a new take unmarked", async () => {
    const result = await startWalkthroughRecordingAction({ walkthroughId: "wt-1" });
    expect(result.ok).toBe(true);
    expect(result.ok && result.existingStartedAt).toBeFalsy();
  });
});
