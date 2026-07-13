import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  cleanupExpired: vi.fn(),
  createBoundary: vi.fn(() => ({})),
  getUser: vi.fn(),
}));

vi.mock("@/lib/audio-upload-authorization", () => ({
  authorizeMobileAudioUpload: mocks.authorize,
}));

vi.mock("@/lib/supabase-audio-upload-finalization", () => ({
  cleanupExpiredAudioUploadReservations: mocks.cleanupExpired,
  createSupabaseAudioUploadAuthorizationBoundary: mocks.createBoundary,
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(() => ({
    auth: { getUser: mocks.getUser },
  })),
}));

import { POST } from "./route";

const walkthroughId = "11111111-1111-4111-8111-111111111111";
const recordingId = "22222222-2222-4222-8222-222222222222";
const storagePath =
  `${recordingId.slice(0, 8)}0000-4000-8000-000000000000/walkthroughs/${walkthroughId}/recording-uploads/${recordingId}.m4a`;
const context = {
  params: Promise.resolve({ id: walkthroughId, recordingId }),
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({
    data: {
      user: {
        id: "22222222-0000-4000-8000-000000000000",
        email: "member@example.com",
        user_metadata: {},
        app_metadata: { account_plan: "free" },
      },
    },
    error: null,
  });
  mocks.cleanupExpired.mockResolvedValue({ expired: 0, cleaned: 0, failed: 0 });
  mocks.authorize.mockResolvedValue({
    ok: true,
    storagePath,
    uploadRequired: true,
    uploadToken: "signed-tus-token",
    signedUploadUrl: "https://storage.example/upload?token=do-not-return",
    reservationExpiresAt: "2026-07-13T20:00:00.000Z",
  });
});

describe("mobile audio upload authorization route", () => {
  it("returns only the signed TUS token and public reservation DTO", async () => {
    const response = await POST(request(), context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      ok: true,
      storagePath,
      uploadRequired: true,
      uploadToken: "signed-tus-token",
      reservationExpiresAt: "2026-07-13T20:00:00.000Z",
    });
    expect(JSON.stringify(body)).not.toContain("do-not-return");
    expect(mocks.cleanupExpired).not.toHaveBeenCalled();
  });

  it("never returns internal diagnostics or provider details", async () => {
    mocks.authorize.mockResolvedValueOnce({
      ok: false,
      code: "storage_unavailable",
      reason: "Audio upload authorization is temporarily unavailable.",
      status: 503,
      diagnostic: {
        stage: "authorization",
        cause: "database_unavailable",
        provider: "raw-secret",
      },
    });

    const response = await POST(request(), context);

    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body).toEqual({
      ok: false,
      code: "storage_unavailable",
      reason: "Audio upload authorization is temporarily unavailable.",
    });
    expect(JSON.stringify(body)).not.toContain("raw-secret");
  });
});

function request() {
  return new Request("https://walkthru.example/api/authorize", {
    method: "POST",
    headers: {
      authorization: "Bearer access-token",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      clientId: recordingId,
      version: 1,
      storagePath,
      contentType: "audio/mp4",
      fileSizeBytes: 197_520,
      durationMs: 12_345,
      startedAt: "2026-07-10T20:00:00.000Z",
      endedAt: "2026-07-10T20:00:12.345Z",
    }),
  });
}
