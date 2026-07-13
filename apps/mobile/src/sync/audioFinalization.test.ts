import { describe, expect, it, vi } from "vitest";
import { finalizeMobileAudioUpload } from "./audioFinalization";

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

describe("mobile audio finalization", () => {
  it("sends only the authenticated finalization DTO to the web boundary", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, idempotent: false }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    await finalizeMobileAudioUpload(input, {
      appUrl: "https://walkthru.example/",
      fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://walkthru.example/api/walkthroughs/walkthrough-1/recordings/recording-1/finalize-upload",
      {
        method: "POST",
        headers: {
          authorization: "Bearer access-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          clientId: "recording-1",
          version: 1,
          storagePath:
            "owner-1/walkthroughs/walkthrough-1/recording-uploads/recording-1.m4a",
          contentType: "audio/mp4",
          fileSizeBytes: 197_520,
          durationMs: 12_345,
          startedAt: "2026-07-10T20:00:00.000Z",
          endedAt: "2026-07-10T20:00:12.345Z",
        }),
        signal: expect.any(AbortSignal),
      },
    );
  });

  it("dead-letters a modified client path rejected by the server", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          code: "wrong_storage_path",
          reason: "Audio storage path is invalid.",
        }),
        { status: 409 },
      ),
    );

    await expect(
      finalizeMobileAudioUpload(input, {
        appUrl: "https://walkthru.example",
        fetchImpl,
      }),
    ).rejects.toMatchObject({
      outboxFailureCode: "payload_mismatch",
      terminalOutboxFailure: true,
    });
  });

  it("keeps unavailable finalization retryable with a redacted error", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          code: "storage_unavailable",
          reason:
            "retry https://project.supabase.co/object?token=secret-value",
        }),
        { status: 503 },
      ),
    );

    await expect(
      finalizeMobileAudioUpload(input, {
        appUrl: "https://walkthru.example",
        fetchImpl,
      }),
    ).rejects.toMatchObject({
      message: "retry [url]",
      outboxFailureCode: "transient_error",
      terminalOutboxFailure: false,
    });
  });

  it("bounds finalization and reports only a redacted timeout stage/cause", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetchImpl = vi.fn((_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("timed out with token=secret", "AbortError")),
        );
      }),
    );

    await expect(
      finalizeMobileAudioUpload(input, {
        appUrl: "https://walkthru.example",
        fetchImpl: fetchImpl as typeof fetch,
        timeoutMs: 1,
      }),
    ).rejects.toMatchObject({
      message: "Audio upload finalization is temporarily unavailable.",
      outboxFailureCode: "transient_error",
      terminalOutboxFailure: false,
    });
    expect(warn).toHaveBeenCalledWith("[audio.sync.failed]", {
      stage: "finalization",
      cause: "timeout",
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret");
    warn.mockRestore();
  });

  it("keeps an expired reservation response retryable for reauthorization", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          code: "authorization_required",
          reason: "Audio upload authorization is missing or expired.",
        }),
        { status: 409 },
      ),
    );

    await expect(
      finalizeMobileAudioUpload(input, {
        appUrl: "https://walkthru.example",
        fetchImpl,
      }),
    ).rejects.toMatchObject({
      outboxFailureCode: "transient_error",
      terminalOutboxFailure: false,
    });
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
      finalizeMobileAudioUpload(input, {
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
});
