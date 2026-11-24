import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { transcribeWithCloudProviders } from "./cloud-transcription-providers";
import {
  OPENAI_TRANSCRIPTION_MAX_BYTES,
  transcribeWithOpenAi,
} from "./openai-transcription-provider";

const env = { WALKTHROUGH_CLOUD_AI_ENABLED: "true", OPENAI_API_KEY: "openai_test" };

function okFetch(text = "Camera over the front door.") {
  return vi.fn(async () => ({
    ok: true,
    json: async () => ({ text }),
  })) as unknown as typeof fetch;
}

describe("transcribeWithOpenAi", () => {
  it("holds a minute's cost, sends the audio and settles the real cost", async () => {
    const fetchImpl = okFetch();
    const holds: number[] = [];
    const settled: number[] = [];
    const result = await transcribeWithOpenAi({
      blob: new Blob(["x"], { type: "audio/mp4" }),
      env,
      fetchImpl,
      durationMs: 60_000,
      holdCredit: async ({ provider, micros }) => {
        expect(provider).toBe("openai");
        holds.push(micros);
        return async (actual) => {
          settled.push(actual);
        };
      },
    });

    expect(result).toMatchObject({ ok: true, providerName: "openai", model: "gpt-4o-mini-transcribe" });
    expect(holds).toEqual([3000]);
    expect(settled).toEqual([3000]);
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect((init.body as FormData).get("model")).toBe("gpt-4o-mini-transcribe");
  });

  it("does not call OpenAI when the credit is used up", async () => {
    const fetchImpl = okFetch();
    const result = await transcribeWithOpenAi({
      blob: new Blob(["x"], { type: "audio/mp4" }),
      env,
      fetchImpl,
      holdCredit: async () => null,
    });
    expect(result).toEqual({ ok: false, reason: "This month's AI allowance is used up." });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("settles 0 when OpenAI refuses the audio", async () => {
    const settled: number[] = [];
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      json: async () => ({ error: { message: "Invalid file format." } }),
    })) as unknown as typeof fetch;
    const result = await transcribeWithOpenAi({
      blob: new Blob(["x"], { type: "audio/webm" }),
      env,
      fetchImpl,
      holdCredit: async () => async (actual) => {
        settled.push(actual);
      },
    });
    expect(result).toEqual({ ok: false, reason: "Invalid file format." });
    expect(settled).toEqual([0]);
  });

  it("leaves a file over 25 MB to the next engine", async () => {
    const big = { size: OPENAI_TRANSCRIPTION_MAX_BYTES + 1, type: "audio/mp4" } as Blob;
    const hold = vi.fn();
    const result = await transcribeWithOpenAi({ blob: big, env, fetchImpl: okFetch(), holdCredit: hold });
    expect(result.ok).toBe(false);
    expect(hold).not.toHaveBeenCalled();
  });
});

describe("transcribeWithCloudProviders with OpenAI", () => {
  it("stays off while cloud AI is off", async () => {
    const fetchImpl = okFetch();
    const result = await transcribeWithCloudProviders({
      blob: new Blob(["x"], { type: "audio/mp4" }),
      env: { OPENAI_API_KEY: "openai_test" },
      fetchImpl,
    });
    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
