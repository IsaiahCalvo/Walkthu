import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  finalize: vi.fn(),
  createBoundary: vi.fn(() => ({})),
  getUser: vi.fn(),
}));

vi.mock("@/lib/audio-upload-finalization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/audio-upload-finalization")>()),
  finalizeMobileAudioUpload: mocks.finalize,
}));

vi.mock("@/lib/supabase-audio-upload-finalization", () => ({
  createSupabaseAudioFinalizationBoundary: mocks.createBoundary,
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(() => ({
    auth: { getUser: mocks.getUser },
  })),
}));

import { POST } from "./route";

const context = {
  params: Promise.resolve({
    id: "11111111-1111-4111-8111-111111111111",
    recordingId: "22222222-2222-4222-8222-222222222222",
  }),
};

describe("mobile audio finalization route", () => {
  it("requires a bearer session", async () => {
    const response = await POST(
      new Request("https://walkthru.example/api/finalize", {
        method: "POST",
        body: JSON.stringify({}),
      }),
      context,
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      code: "unauthorized",
      reason: "Authentication required.",
    });
  });

  it("rejects malformed authenticated bodies before creating clients", async () => {
    const response = await POST(
      new Request("https://walkthru.example/api/finalize", {
        method: "POST",
        headers: {
          authorization: "Bearer access-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ clientId: "modified" }),
      }),
      context,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: "invalid_request",
    });
  });

  it("rejects an oversized streamed body despite a forged Content-Length", async () => {
    const response = await POST(
      new Request("https://walkthru.example/api/finalize", {
        method: "POST",
        headers: {
          authorization: "Bearer access-token",
          "content-type": "application/json",
          "content-length": "1",
        },
        body: JSON.stringify({ padding: "x".repeat(16 * 1024) }),
      }),
      context,
    );

    expect(response.status).toBe(400);
  });

  it("does not return internal stage/cause or provider errors", async () => {
    mocks.getUser.mockResolvedValueOnce({
      data: {
        user: {
          id: "33333333-3333-4333-8333-333333333333",
          email: "member@example.com",
          user_metadata: {},
          app_metadata: { account_plan: "free" },
        },
      },
      error: null,
    });
    mocks.finalize.mockResolvedValueOnce({
      ok: false,
      code: "persistence_failed",
      reason: "Audio upload could not be finalized.",
      status: 503,
      diagnostic: {
        stage: "persist",
        cause: "database_unavailable",
        providerError: "raw-secret",
      },
    });
    const response = await POST(
      new Request("https://walkthru.example/api/finalize", {
        method: "POST",
        headers: {
          authorization: "Bearer access-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          clientId: "22222222-2222-4222-8222-222222222222",
          version: 1,
          storagePath:
            "33333333-3333-4333-8333-333333333333/walkthroughs/11111111-1111-4111-8111-111111111111/recording-uploads/22222222-2222-4222-8222-222222222222.m4a",
          contentType: "audio/mp4",
          fileSizeBytes: 197_520,
          durationMs: 12_345,
          startedAt: "2026-07-10T20:00:00.000Z",
          endedAt: "2026-07-10T20:00:12.345Z",
        }),
      }),
      context,
    );

    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body).toEqual({
      ok: false,
      code: "persistence_failed",
      reason: "Audio upload could not be finalized.",
    });
    expect(JSON.stringify(body)).not.toContain("raw-secret");
  });
});
