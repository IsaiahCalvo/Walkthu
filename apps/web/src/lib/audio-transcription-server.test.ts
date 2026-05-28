import { describe, expect, it, vi } from "vitest";
import { transcribeAudioBlob } from "./audio-transcription-server";

describe("transcribeAudioBlob", () => {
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
      env: { DEEPGRAM_API_KEY: "dg_test" },
      fetchImpl,
    });

    expect(result).toEqual({
      ok: true,
      text: "Confirm panel access before Tuesday.",
      provider: "cloud",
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
  });
});
