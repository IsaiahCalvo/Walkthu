import { afterEach, describe, expect, it, vi } from "vitest";

const transcribeAudioBlobWithLocalWhisper = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("./local-transcription", () => ({
  transcribeAudioBlobWithLocalWhisper,
}));

import { transcribeAudioBlob } from "./audio-transcription-server";

describe("transcribeAudioBlob", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("uses Deepgram Nova-3 when cloud mode has a Deepgram key", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        results: {
          channels: [
            {
              alternatives: [
                {
                  transcript: "Confirm panel access before Tuesday.",
                },
              ],
            },
          ],
        },
      }),
    })) as unknown as typeof fetch;

    const result = await transcribeAudioBlob({
      recordingId: "recording-1",
      storagePath: "recording.webm",
      blob: new Blob(["audio"], { type: "audio/webm" }),
      mode: "cloud",
      env: { WALKTHROUGH_CLOUD_AI_ENABLED: "true", DEEPGRAM_API_KEY: "dg_test" },
      fetchImpl,
    });

    expect(result).toEqual({
      ok: true,
      text: "Confirm panel access before Tuesday.",
      provider: "cloud",
      providerName: "deepgram",
      model: "nova-3",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      expect.stringContaining("api.deepgram.com/v1/listen"),
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Token dg_test",
        }),
      }),
    );
    expect(transcribeAudioBlobWithLocalWhisper).not.toHaveBeenCalled();
  });

  it("prefers cloud transcription before local Whisper in auto mode", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        results: {
          channels: [
            {
              alternatives: [{ transcript: "Use the cloud path first." }],
            },
          ],
        },
      }),
    })) as unknown as typeof fetch;

    const result = await transcribeAudioBlob({
      recordingId: "recording-1",
      storagePath: "recording.webm",
      blob: new Blob(["audio"], { type: "audio/webm" }),
      mode: "auto",
      env: { WALKTHROUGH_CLOUD_AI_ENABLED: "true", DEEPGRAM_API_KEY: "dg_test" },
      fetchImpl,
    });

    expect(result).toMatchObject({
      ok: true,
      text: "Use the cloud path first.",
      provider: "cloud",
      providerName: "deepgram",
      model: "nova-3",
    });
    expect(transcribeAudioBlobWithLocalWhisper).not.toHaveBeenCalled();
  });

  it("falls back to AssemblyAI when Deepgram fails", async () => {
    const fetchImpl = vi.fn(async (request: RequestInfo | URL) => {
      const url = String(request);
      if (url.includes("api.deepgram.com")) {
        return jsonResponse({ message: "Deepgram unavailable" }, false);
      }
      if (url.endsWith("/v2/upload")) {
        return jsonResponse({ upload_url: "https://cdn.assemblyai.com/upload/audio" });
      }
      if (url.endsWith("/v2/transcript")) {
        return jsonResponse({ id: "assembly-transcript-1" });
      }
      if (url.endsWith("/v2/transcript/assembly-transcript-1")) {
        return jsonResponse({
          status: "completed",
          text: "AssemblyAI backup transcript.",
        });
      }
      return jsonResponse({ error: "unexpected request" }, false);
    }) as unknown as typeof fetch;

    const result = await transcribeAudioBlob({
      recordingId: "recording-1",
      storagePath: "recording.webm",
      blob: new Blob(["audio"], { type: "audio/webm" }),
      mode: "cloud",
      env: {
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        DEEPGRAM_API_KEY: "dg_test",
        ASSEMBLYAI_API_KEY: "assembly_test",
        WALKTHROUGH_ASSEMBLYAI_POLL_MS: "1",
      },
      fetchImpl,
    });

    expect(result).toEqual({
      ok: true,
      text: "AssemblyAI backup transcript.",
      provider: "cloud",
      providerName: "assemblyai",
      model: "universal-2",
      requestId: "assembly-transcript-1",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.assemblyai.com/v2/upload",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "assembly_test",
        }),
      }),
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.assemblyai.com/v2/transcript",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          audio_url: "https://cdn.assemblyai.com/upload/audio",
          speech_models: ["universal-2"],
          format_text: true,
          punctuate: true,
        }),
      }),
    );
  });

  it("keeps AssemblyAI QA comparison separate when comparison mode is enabled", async () => {
    const fetchImpl = vi.fn(async (request: RequestInfo | URL) => {
      const url = String(request);
      if (url.includes("api.deepgram.com")) {
        return jsonResponse({
          results: {
            channels: [
              {
                alternatives: [{ transcript: "Deepgram canonical transcript." }],
              },
            ],
          },
        });
      }
      if (url.endsWith("/v2/upload")) {
        return jsonResponse({ upload_url: "https://cdn.assemblyai.com/upload/audio" });
      }
      if (url.endsWith("/v2/transcript")) {
        return jsonResponse({ id: "assembly-compare-1" });
      }
      if (url.endsWith("/v2/transcript/assembly-compare-1")) {
        return jsonResponse({
          status: "completed",
          text: "AssemblyAI comparison transcript.",
        });
      }
      return jsonResponse({ error: "unexpected request" }, false);
    }) as unknown as typeof fetch;

    const result = await transcribeAudioBlob({
      recordingId: "recording-1",
      storagePath: "recording.webm",
      blob: new Blob(["audio"], { type: "audio/webm" }),
      mode: "cloud",
      env: {
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        DEEPGRAM_API_KEY: "dg_test",
        ASSEMBLYAI_API_KEY: "assembly_test",
        WALKTHROUGH_ASSEMBLYAI_COMPARE: "true",
        WALKTHROUGH_ASSEMBLYAI_POLL_MS: "1",
      },
      fetchImpl,
    });

    expect(result).toEqual({
      ok: true,
      text: "Deepgram canonical transcript.",
      provider: "cloud",
      providerName: "deepgram",
      model: "nova-3",
      comparison: {
        providerName: "assemblyai",
        model: "universal-2",
        requestId: "assembly-compare-1",
        text: "AssemblyAI comparison transcript.",
      },
    });
  });

  it("does not run AssemblyAI comparison from profile alone", async () => {
    const fetchImpl = vi.fn(async (request: RequestInfo | URL) => {
      const url = String(request);
      if (url.includes("api.deepgram.com")) {
        return jsonResponse({
          results: {
            channels: [
              {
                alternatives: [{ transcript: "Deepgram transcript." }],
              },
            ],
          },
        });
      }
      return jsonResponse({ error: "unexpected request" }, false);
    }) as unknown as typeof fetch;

    const result = await transcribeAudioBlob({
      recordingId: "recording-1",
      storagePath: "recording.webm",
      blob: new Blob(["audio"], { type: "audio/webm" }),
      mode: "cloud",
      env: {
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        DEEPGRAM_API_KEY: "dg_test",
        ASSEMBLYAI_API_KEY: "assembly_test",
        WALKTHROUGH_TRANSCRIPTION_PROFILE: "premium_best",
      },
      fetchImpl,
    });

    expect(result).toMatchObject({
      ok: true,
      text: "Deepgram transcript.",
      providerName: "deepgram",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("does not use OpenAI as a speech-to-text fallback", async () => {
    const fetchMock = vi.fn(async (request: RequestInfo | URL) => {
      void request;
      return jsonResponse({ message: "Deepgram unavailable" }, false);
    });
    const fetchImpl = fetchMock as unknown as typeof fetch;

    const result = await transcribeAudioBlob({
      recordingId: "recording-1",
      storagePath: "recording.webm",
      blob: new Blob(["audio"], { type: "audio/webm" }),
      mode: "cloud",
      env: {
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        DEEPGRAM_API_KEY: "dg_test",
        OPENAI_API_KEY: "openai_test",
      },
      fetchImpl,
    });

    expect(result).toMatchObject({
      ok: false,
      reason: "Deepgram unavailable",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain("openai.com");
  });

  it("in Auto says why the cloud engine failed when there is no local one (#836)", async () => {
    transcribeAudioBlobWithLocalWhisper.mockResolvedValue({ ok: false, reason: "Not set up." });
    const result = await transcribeAudioBlob({
      recordingId: "recording-1",
      storagePath: "recording.webm",
      blob: new Blob(["audio"], { type: "audio/webm" }),
      mode: "auto",
      env: { WALKTHROUGH_CLOUD_AI_ENABLED: "true", DEEPGRAM_API_KEY: "dg_test" },
      fetchImpl: vi.fn(async () => ({
        ok: false,
        status: 429,
        json: async () => ({ message: "Too many requests" }),
      })) as unknown as typeof fetch,
    });
    expect(result).toMatchObject({ ok: false, errorCode: "provider_rate_limited" });
  });

  it("does not call paid cloud providers when keys exist but cloud AI is not enabled", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;

    const result = await transcribeAudioBlob({
      recordingId: "recording-1",
      storagePath: "recording.webm",
      blob: new Blob(["audio"], { type: "audio/webm" }),
      mode: "cloud",
      env: { DEEPGRAM_API_KEY: "dg_test" },
      fetchImpl,
    });

    expect(result).toMatchObject({
      ok: false,
      reason: "Cloud AI is currently disabled.",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("keeps explicit offline mode local-only", async () => {
    transcribeAudioBlobWithLocalWhisper.mockResolvedValue({
      ok: true,
      text: "Local transcript.",
    });
    const fetchImpl = vi.fn() as unknown as typeof fetch;

    const result = await transcribeAudioBlob({
      recordingId: "recording-1",
      storagePath: "recording.webm",
      blob: new Blob(["audio"], { type: "audio/webm" }),
      mode: "offline",
      env: {
        DEEPGRAM_API_KEY: "dg_test",
        ASSEMBLYAI_API_KEY: "assembly_test",
      },
      fetchImpl,
    });

    expect(result).toEqual({
      ok: true,
      text: "Local transcript.",
      provider: "offline",
      model: "whisper.cpp",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

function jsonResponse(body: Record<string, unknown>, ok = true) {
  return {
    ok,
    json: async () => body,
  };
}
