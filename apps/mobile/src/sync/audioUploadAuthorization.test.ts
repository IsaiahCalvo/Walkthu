import { afterEach, describe, expect, it, vi } from "vitest";
import { authorizeMobileAudioUpload } from "./audioUploadAuthorization";

const input = {
  accessToken: "access-token",
  walkthroughId: "walkthrough-1",
  recordingId: "recording-1",
  clientId: "recording-1",
  version: 1,
  storagePath:
    "owner-1/walkthroughs/walkthrough-1/recording-uploads/recording-1.m4a",
  contentType: "audio/mp4",
  fileSizeBytes: 197_520,
  durationMs: 12_345,
  startedAt: "2026-07-10T20:00:00.000Z",
  endedAt: "2026-07-10T20:00:12.345Z",
};

afterEach(() => vi.restoreAllMocks());

describe("mobile audio upload authorization", () => {
  it("requests a server-reserved exact path and returns its signed TUS token", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          storagePath: input.storagePath,
          uploadRequired: true,
          uploadToken: "signed-tus-token",
          reservationExpiresAt: "2026-07-11T22:00:00.000Z",
        }),
        { status: 200 },
      ),
    );

    await expect(
      authorizeMobileAudioUpload(input, {
        appUrl: "https://walkthru.example/",
        fetchImpl,
      }),
    ).resolves.toMatchObject({
      storagePath: input.storagePath,
      uploadRequired: true,
      uploadToken: "signed-tus-token",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://walkthru.example/api/walkthroughs/walkthrough-1/recordings/recording-1/authorize-upload",
      expect.objectContaining({
        method: "POST",
        headers: {
          authorization: "Bearer access-token",
          "content-type": "application/json",
        },
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("dead-letters quota denial before any bytes are uploaded", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          code: "quota_exceeded",
          reason: "This upload would exceed the storage limit for this workspace.",
        }),
        { status: 422 },
      ),
    );

    await expect(
      authorizeMobileAudioUpload(input, {
        appUrl: "https://walkthru.example",
        fetchImpl,
      }),
    ).rejects.toMatchObject({
      outboxFailureCode: "payload_mismatch",
      terminalOutboxFailure: true,
    });
  });

  it("keeps provider failures generic and retryable", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetchImpl = vi.fn().mockRejectedValue(
      new Error("https://project.supabase.co?token=secret"),
    );

    await expect(
      authorizeMobileAudioUpload(input, {
        appUrl: "https://walkthru.example",
        fetchImpl,
      }),
    ).rejects.toMatchObject({
      message: "Audio upload authorization is temporarily unavailable.",
      outboxFailureCode: "transient_error",
      terminalOutboxFailure: false,
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret");
  });

  it("tags only an explicit unauthorized response for one session refresh", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          code: "unauthorized",
          reason: "Authentication required.",
        }),
        { status: 401 },
      ),
    );

    await expect(
      authorizeMobileAudioUpload(input, {
        appUrl: "https://walkthru.example",
        fetchImpl,
      }),
    ).rejects.toMatchObject({
      message: "Authentication is temporarily unavailable.",
      mobileAuthenticationRefreshRequired: true,
      outboxFailureCode: "transient_error",
      terminalOutboxFailure: false,
    });
  });

  it("bounds authorization and reports only a redacted timeout stage/cause", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetchImpl = vi.fn((_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("timed out with token=secret", "AbortError")),
        );
      }),
    );

    await expect(
      authorizeMobileAudioUpload(input, {
        appUrl: "https://walkthru.example",
        fetchImpl: fetchImpl as typeof fetch,
        timeoutMs: 1,
      }),
    ).rejects.toMatchObject({
      message: "Audio upload authorization is temporarily unavailable.",
      outboxFailureCode: "transient_error",
      terminalOutboxFailure: false,
    });
    expect(warn).toHaveBeenCalledWith("[audio.sync.failed]", {
      stage: "authorization",
      cause: "timeout",
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret");
  });
});
