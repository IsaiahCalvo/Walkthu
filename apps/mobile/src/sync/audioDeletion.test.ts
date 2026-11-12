import { describe, expect, it, vi } from "vitest";
import { deleteMobileAudioRecording } from "./audioDeletion";

const input = {
  accessToken: "access-token",
  walkthroughId: "11111111-1111-4111-8111-111111111111",
  recordingId: "22222222-2222-4222-8222-222222222222",
};

describe("mobile audio recording deletion", () => {
  it("uses the authenticated server deletion boundary", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      Response.json({ ok: true }, { status: 200 }),
    );

    await expect(
      deleteMobileAudioRecording(input, {
        appUrl: "https://walkthru.example/",
        fetchImpl,
      }),
    ).resolves.toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://walkthru.example/api/walkthroughs/11111111-1111-4111-8111-111111111111/recordings/22222222-2222-4222-8222-222222222222",
      expect.objectContaining({
        method: "DELETE",
        headers: expect.objectContaining({
          authorization: "Bearer access-token",
        }),
      }),
    );
  });

  it("sends the audio-only choice to the server", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      Response.json({ ok: true }, { status: 200 }),
    );

    await deleteMobileAudioRecording(
      { ...input, mode: "audio_only" },
      { appUrl: "https://walkthru.example", fetchImpl },
    );
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      "https://walkthru.example/api/walkthroughs/11111111-1111-4111-8111-111111111111/recordings/22222222-2222-4222-8222-222222222222?mode=audio_only",
    );
  });

  it("keeps network and server failures retryable without exposing details", async () => {
    const networkFailure = deleteMobileAudioRecording(input, {
      appUrl: "https://walkthru.example",
      fetchImpl: vi.fn().mockRejectedValue(new Error("provider secret")),
    });
    await expect(networkFailure).rejects.toMatchObject({
      outboxFailureCode: "transient_error",
      terminalOutboxFailure: false,
      message: "Audio recording deletion is temporarily unavailable.",
    });

    const providerFailure = deleteMobileAudioRecording(input, {
      appUrl: "https://walkthru.example",
      fetchImpl: vi.fn().mockResolvedValue(
        new Response("postgres provider secret", { status: 503 }),
      ),
    });
    await expect(providerFailure).rejects.toMatchObject({
      outboxFailureCode: "transient_error",
      terminalOutboxFailure: false,
      message: "Audio recording could not be deleted.",
    });
  });

  it("dead-letters authorization and identity conflicts", async () => {
    const failure = deleteMobileAudioRecording(input, {
      appUrl: "https://walkthru.example",
      fetchImpl: vi.fn().mockResolvedValue(
        Response.json(
          { ok: false, code: "forbidden", reason: "Deletion is not allowed." },
          { status: 403 },
        ),
      ),
    });
    await expect(failure).rejects.toMatchObject({
      outboxFailureCode: "payload_mismatch",
      terminalOutboxFailure: true,
      message: "Deletion is not allowed.",
    });
  });
});
