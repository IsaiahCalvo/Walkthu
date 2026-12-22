import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { transcribeWithCloudProviders } from "./cloud-transcription-providers";
import {
  alignWordsToTimes,
  hintPrompt,
  OPENAI_TRANSCRIPTION_MAX_BYTES,
  transcribeWithOpenAi,
} from "./openai-transcription-provider";

const env = { WALKTHROUGH_CLOUD_AI_ENABLED: "true", OPENAI_API_KEY: "openai_test" };
const timingEnv = { ...env, WALKTHROUGH_OPENAI_TIMING_MODEL: "on" };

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
    expect(result).toEqual({
      ok: false,
      reason: "This month's AI allowance is used up.",
      errorCode: "quota_exceeded",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("settles 0 when OpenAI refuses the audio", async () => {
    const settled: number[] = [];
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 400,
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
    expect(result).toMatchObject({ ok: false, reason: "Invalid file format." });
    expect(settled).toEqual([0]);
  });

  it.each([
    ["an answer it can't read", {}, 0],
    ["no words, and no bill", { text: "" }, 0],
    ["no words, but billed 60 seconds", { text: "", usage: { type: "duration", seconds: 60 } }, 4500],
  ])("counts only what OpenAI billed for %s (#837)", async (_case, body, billed) => {
    const settled: number[] = [];
    const result = await transcribeWithOpenAi({
      blob: new Blob(["x"], { type: "audio/webm" }),
      env,
      fetchImpl: vi.fn(async () => ({ ok: true, json: async () => body })) as unknown as typeof fetch,
      durationMs: 60_000,
      holdCredit: async () => async (actual) => {
        settled.push(actual);
      },
    });
    expect(result).toMatchObject({ ok: false, errorCode: "empty_output" });
    expect(settled).toEqual([billed]);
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

describe("line times from a second pass", () => {
  const diarized = {
    text: "Camera over the dor. P T Z in the lobby.",
    segments: [
      { start: 1, end: 3, speaker: "A", text: "Camera over the dor." },
      { start: 3.5, end: 4, speaker: "A", text: "Yes." },
      { start: 60, end: 62, speaker: "B", text: "P T Z in the lobby." },
    ],
    usage: { type: "tokens", input_tokens: 1000, input_token_details: { audio_tokens: 1000 }, output_tokens: 100 },
  };

  function twoCallFetch(words: Record<string, unknown>, timing: Record<string, unknown> | Error, timingOk = true) {
    return vi.fn(async (_url: string, init: RequestInit) => {
      const body = init.body as FormData;
      if (body.get("model") === "gpt-transcribe") return { ok: true, json: async () => words };
      if (timing instanceof Error) throw timing;
      return { ok: timingOk, status: timingOk ? 200 : 500, json: async () => timing };
    }) as unknown as typeof fetch;
  }

  it("lays gpt-transcribe's words on the diarize model's times and speakers", async () => {
    const fetchImpl = twoCallFetch({ text: "Camera over the door. Yes. PTZ in the lobby." }, diarized);
    const holds: number[] = [];
    const settled: number[] = [];
    const result = await transcribeWithOpenAi({
      blob: new Blob(["x"], { type: "audio/mp4" }),
      env: timingEnv,
      fetchImpl,
      durationMs: 60_000,
      holdCredit: async ({ micros }) => {
        holds.push(micros);
        return async (actual) => {
          settled.push(actual);
        };
      },
    });
    expect(result).toMatchObject({
      ok: true,
      text: "Camera over the door. Yes. PTZ in the lobby.",
      segments: [
        { startMs: 1000, endMs: 4000, speaker: "A", text: "Camera over the door. Yes." },
        { startMs: 60000, endMs: 62000, speaker: "B", text: "PTZ in the lobby." },
      ],
    });
    // Hold: a minute of gpt-transcribe ($0.0045) plus a minute of timing ($0.02).
    expect(holds).toEqual([4500 + 20000]);
    // Settle: words by the minute, timing by its tokens (1000 x $6 + 100 x $10 per 1M).
    expect(settled).toEqual([4500 + 7000]);
    const timingCall = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls
      .map(([, init]) => init.body as FormData)
      .find((body) => body.get("model") === "gpt-4o-transcribe-diarize");
    expect(timingCall?.get("response_format")).toBe("diarized_json");
    expect(timingCall?.get("chunking_strategy")).toBe("auto");
    expect(timingCall?.get("prompt")).toBeNull();
  });

  it("still returns the words when the timing pass fails", async () => {
    for (const timing of [new Error("network down"), { error: { message: "busy" } }]) {
      const result = await transcribeWithOpenAi({
        blob: new Blob(["x"], { type: "audio/mp4" }),
        env: timingEnv,
        fetchImpl: twoCallFetch({ text: "Camera one." }, timing, false),
        holdCredit: async () => async () => {},
      });
      expect(result).toMatchObject({ ok: true, text: "Camera one." });
      expect(result.ok && "segments" in result).toBe(false);
    }
  });

  it("makes no timing call unless it is turned on, or when the model has its own times", async () => {
    for (const extra of [
      { WALKTHROUGH_OPENAI_TIMING_MODEL: undefined },
      { WALKTHROUGH_OPENAI_LINE_TIMES: "off" },
      { WALKTHROUGH_OPENAI_TIMING_MODEL: "off" },
      { WALKTHROUGH_OPENAI_TRANSCRIBE_MODEL: "whisper-1" },
    ]) {
      const fetchImpl = okFetch();
      await transcribeWithOpenAi({
        blob: new Blob(["x"], { type: "audio/mp4" }),
        env: { ...timingEnv, ...extra },
        fetchImpl,
        holdCredit: async () => async () => {},
      });
      expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
    }
  });
});

describe("timing pass limits", () => {
  it("skips the timing pass on a recording over 5 minutes", async () => {
    const fetchImpl = okFetch();
    await transcribeWithOpenAi({
      blob: new Blob(["x"], { type: "audio/mp4" }),
      env: timingEnv,
      fetchImpl,
      durationMs: 6 * 60_000,
      holdCredit: async () => async () => {},
    });
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
  });

  it("settles the timing pass's cost when it times out", async () => {
    const settled: number[] = [];
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
      if ((init.body as FormData).get("model") !== "gpt-transcribe") throw new Error("aborted");
      return { ok: true, json: async () => ({ text: "Camera one." }) };
    }) as unknown as typeof fetch;
    const result = await transcribeWithOpenAi({
      blob: new Blob(["x"], { type: "audio/mp4" }),
      env: timingEnv,
      fetchImpl,
      durationMs: 60_000,
      holdCredit: async () => async (actual) => {
        settled.push(actual);
      },
    });
    expect(result).toMatchObject({ ok: true, text: "Camera one." });
    expect(settled).toEqual([4500 + 20000]);
  });
});

describe("alignWordsToTimes", () => {
  it("follows the timed words in order and never steps back a line", () => {
    const out = alignWordsToTimes("door camera one. lobby door two.", [
      { startMs: 0, endMs: 1000, speaker: "A", text: "door camera one" },
      { startMs: 5000, endMs: 6000, speaker: "B", text: "lobby door two" },
    ]);
    expect(out).toEqual([
      { startMs: 0, endMs: 1000, speaker: "A", text: "door camera one." },
      { startMs: 5000, endMs: 6000, speaker: "B", text: "lobby door two." },
    ]);
  });

  it("keeps words the timing pass missed on the line they fall in", () => {
    const out = alignWordsToTimes("Camera um over the door. Lobby.", [
      { startMs: 0, endMs: 1000, text: "Camera over the door." },
      { startMs: 9000, endMs: 9500, text: "Lobby." },
    ]);
    expect(out.map((line) => line.text)).toEqual(["Camera um over the door.", "Lobby."]);
  });

  it("joins lines from one speaker less than 1.5 s apart, not other speakers", () => {
    const out = alignWordsToTimes("a b c", [
      { startMs: 0, endMs: 1000, speaker: "A", text: "a" },
      { startMs: 2000, endMs: 3000, speaker: "A", text: "b" },
      { startMs: 3200, endMs: 4000, speaker: "B", text: "c" },
    ]);
    expect(out).toEqual([
      { startMs: 0, endMs: 3000, speaker: "A", text: "a b" },
      { startMs: 3200, endMs: 4000, speaker: "B", text: "c" },
    ]);
  });

  it("stays in step when one side has a long run of words the other dropped", () => {
    const chatter = Array.from({ length: 40 }, (_, i) => `um${i}`).join(" ");
    const out = alignWordsToTimes("camera over the door. lobby speaker.", [
      { startMs: 0, endMs: 9000, speaker: "A", text: chatter },
      { startMs: 10000, endMs: 12000, speaker: "B", text: "camera over the door" },
      { startMs: 20000, endMs: 21000, speaker: "A", text: "lobby speaker" },
    ]);
    expect(out).toEqual([
      { startMs: 10000, endMs: 12000, speaker: "B", text: "camera over the door." },
      { startMs: 20000, endMs: 21000, speaker: "A", text: "lobby speaker." },
    ]);
  });

  it("stops joining one speaker's lines at 12 s", () => {
    const timed = Array.from({ length: 10 }, (_, i) => ({ startMs: i * 4000, endMs: i * 4000 + 3500, speaker: "A", text: `w${i}` }));
    const out = alignWordsToTimes(timed.map((t) => t.text).join(" "), timed);
    expect(out.map((line) => [line.startMs, line.endMs])).toEqual([
      [0, 11500],
      [12000, 23500],
      [24000, 35500],
      [36000, 39500],
    ]);
  });

  it("splits a line over 15 s at sentence ends, sharing its time by words", () => {
    const text = "One two three four. Five six seven eight. Nine ten eleven twelve.";
    const out = alignWordsToTimes(text, [{ startMs: 0, endMs: 36000, speaker: "A", text }]);
    expect(out).toEqual([
      { startMs: 0, endMs: 12000, speaker: "A", text: "One two three four." },
      { startMs: 12000, endMs: 24000, speaker: "A", text: "Five six seven eight." },
      { startMs: 24000, endMs: 36000, speaker: "A", text: "Nine ten eleven twelve." },
    ]);
  });

  it("keeps a long line with no sentence end whole", () => {
    const out = alignWordsToTimes("a b c d", [{ startMs: 0, endMs: 30000, text: "a b c d" }]);
    expect(out).toEqual([{ startMs: 0, endMs: 30000, text: "a b c d" }]);
  });

  it("splits an oversized single sentence inside a 60 s segment so no cue stays minute-long", () => {
    const firstSentence = `${Array.from({ length: 35 }, (_, i) => `word${i + 1}`).join(" ")}.`;
    const secondSentence = "Check the south corner cable run now.";
    const text = `${firstSentence} ${secondSentence}`;
    const out = alignWordsToTimes(text, [{ startMs: 0, endMs: 60000, speaker: "A", text }]);

    expect(out.length).toBeGreaterThanOrEqual(5);
    expect(out[0].startMs).toBe(0);
    expect(out[out.length - 1].endMs).toBe(60000);
    for (const cue of out) {
      expect(cue.endMs - cue.startMs).toBeLessThanOrEqual(15000);
      expect(cue.speaker).toBe("A");
    }
    expect(out.map((cue) => cue.text).join(" ")).toBe(text);
  });

  it("keeps decimals like Door 4.2 intact and stays within the segment time bounds", () => {
    const text = "Mount this on \u201cDoor 4.2\u201d. Check the run by the camera. Leave a spare cable.";
    const out = alignWordsToTimes(text, [{ startMs: 0, endMs: 30000, speaker: "A", text }]);

    expect(out).toEqual([
      { startMs: 0, endMs: 10000, speaker: "A", text: "Mount this on \u201cDoor 4.2\u201d." },
      { startMs: 10000, endMs: 22000, speaker: "A", text: "Check the run by the camera." },
      { startMs: 22000, endMs: 30000, speaker: "A", text: "Leave a spare cable." },
    ]);
  });

  it("gives nothing when there are no times", () => {
    expect(alignWordsToTimes("Camera one.", [])).toEqual([]);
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
