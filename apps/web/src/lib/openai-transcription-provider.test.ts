import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { transcribeWithCloudProviders } from "./cloud-transcription-providers";
import {
  hintPrompt,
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

    expect(result).toMatchObject({ ok: true, providerName: "openai", model: "gpt-transcribe" });
    expect(holds).toEqual([4500]);
    expect(settled).toEqual([4500]);
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect((init.body as FormData).get("model")).toBe("gpt-transcribe");
    // gpt-transcribe answers json or text only, so it gets no line-times ask.
    expect((init.body as FormData).get("response_format")).toBe("json");
    expect((init.body as FormData).get("timestamp_granularities[]")).toBeNull();
  });

  it("holds for the longest audio the file could hold when it says less", async () => {
    const holds: number[] = [];
    const settled: number[] = [];
    // 1.5 MB claimed as 10 seconds: the hold covers 1,000 seconds at 12 kbps
    // ($0.0045 a minute).
    await transcribeWithOpenAi({
      blob: new Blob([new Uint8Array(1_500_000)], { type: "audio/webm" }),
      env,
      fetchImpl: okFetch(),
      durationMs: 10_000,
      holdCredit: async ({ micros }) => {
        holds.push(micros);
        return async (actual) => {
          settled.push(actual);
        };
      },
    });
    expect(holds).toEqual([75_000]);
    expect(settled).toEqual([750]);
  });

  it("settles the length OpenAI says it billed", async () => {
    const settled: number[] = [];
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({ text: "Camera one.", usage: { type: "duration", seconds: 120 } }),
    })) as unknown as typeof fetch;
    await transcribeWithOpenAi({
      blob: new Blob(["x"], { type: "audio/webm" }),
      env,
      fetchImpl,
      durationMs: 60_000,
      holdCredit: async () => async (actual) => {
        settled.push(actual);
      },
    });
    expect(settled).toEqual([9000]);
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

describe("line times and word hints", () => {
  const whisperEnv = { ...env, WALKTHROUGH_OPENAI_TRANSCRIBE_MODEL: "whisper-1" };

  it("returns each line's real start and end", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        text: "Camera over the door. PTZ in the lobby.",
        segments: [
          { id: 0, start: 1.2, end: 3.5, text: " Camera over the door." },
          { id: 1, start: 64, end: 66.25, text: " PTZ in the lobby." },
          { id: 2, start: 70, end: 69, text: "bad times" },
        ],
      }),
    })) as unknown as typeof fetch;
    const result = await transcribeWithOpenAi({
      blob: new Blob(["x"], { type: "audio/mp4" }),
      env: whisperEnv,
      fetchImpl,
      holdCredit: async () => async () => {},
    });
    expect(result).toMatchObject({
      ok: true,
      segments: [
        { startMs: 1200, endMs: 3500, text: "Camera over the door." },
        { startMs: 64000, endMs: 66250, text: "PTZ in the lobby." },
      ],
    });
  });

  it("asks again for plain text when the model turns line times down", async () => {
    const bodies: FormData[] = [];
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(init.body as FormData);
      if (bodies.length === 1) {
        return {
          ok: false,
          status: 400,
          json: async () => ({ error: { message: "response_format 'verbose_json' is not compatible with model", param: "response_format" } }),
        };
      }
      return { ok: true, json: async () => ({ text: "Camera one." }) };
    }) as unknown as typeof fetch;
    const result = await transcribeWithOpenAi({
      blob: new Blob(["x"], { type: "audio/mp4" }),
      env: whisperEnv,
      fetchImpl,
      holdCredit: async () => async () => {},
    });
    expect(result).toMatchObject({ ok: true, text: "Camera one." });
    expect(result.ok && "segments" in result).toBe(false);
    expect(bodies.map((body) => body.get("response_format"))).toEqual(["verbose_json", "json"]);
    expect(bodies[0].get("timestamp_granularities[]")).toBe("segment");
  });

  it("keeps plain json for the older 4o models", async () => {
    const fetchImpl = okFetch();
    await transcribeWithOpenAi({
      blob: new Blob(["x"], { type: "audio/mp4" }),
      env: { ...env, WALKTHROUGH_OPENAI_TRANSCRIBE_MODEL: "gpt-4o-mini-transcribe" },
      fetchImpl,
      holdCredit: async () => async () => {},
    });
    const [, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect((init.body as FormData).get("response_format")).toBe("json");
  });

  it("sends the walk's words as a prompt", async () => {
    const fetchImpl = okFetch();
    await transcribeWithOpenAi({
      blob: new Blob(["x"], { type: "audio/mp4" }),
      env,
      fetchImpl,
      hints: ["PTZ Camera", "IDF-2", "ptz camera", " "],
      holdCredit: async () => async () => {},
    });
    const [, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect((init.body as FormData).get("prompt")).toBe("A site walk. Names that may come up: PTZ Camera, IDF-2.");
  });

  it("sends no prompt when there are no words", () => {
    expect(hintPrompt([])).toBeNull();
    expect(hintPrompt(undefined)).toBeNull();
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
