import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeTranscriptCues } from "@walkthrough/shared";

vi.mock("@/app/actions/audio-actions", () => ({
  createWalkthroughRecordingUploadUrlAction: vi.fn(),
  attachWalkthroughRecordingStoragePathAction: vi.fn(),
}));

import { startWalkthroughRecorder } from "./walkthrough-audio";
import { transcribeWithDeepgram } from "./deepgram-transcription-provider";
import { generateMeetingIntelligence } from "./meeting-intelligence-server";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("PR 636 review finding #1: Stop keeps final audio chunk after recorder error", () => {
  it("waits for final data and onstop when onerror fires with inactive state during finish()", async () => {
    let instance!: FakeRecorder;
    class FakeRecorder {
      static isTypeSupported = () => true;
      state: "inactive" | "recording" | "paused" = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      constructor() {
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        instance = this;
      }
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
      }
      chunk(text: string) {
        this.ondataavailable?.({ data: new Blob([text], { type: "audio/webm" }) });
      }
    }

    vi.stubGlobal("MediaRecorder", FakeRecorder);
    const handle = startWalkthroughRecorder({
      stream: {} as MediaStream,
      recordingId: "error-before-final-chunk",
    });

    instance.chunk("first chunk");
    const stopping = handle.finish();

    // Spec allows an error event while inactive before the final dataavailable + stop events.
    instance.onerror?.({ error: { message: "mock input error" } });

    const settledEarly = await Promise.race([
      stopping.then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 25)),
    ]);
    expect(settledEarly).toBe(false);

    instance.chunk(" plus final chunk");
    instance.onstop?.();

    const finished = await stopping;
    expect(finished.ok).toBe(true);
    if (!finished.ok) throw new Error(finished.reason);
    await expect(finished.blob.text()).resolves.toBe("first chunk plus final chunk");
  });

  it("still bounds finish() by the deadline if onerror fires and onstop never arrives", async () => {
    vi.useFakeTimers();
    let instance!: SilentErrorRecorder;
    class SilentErrorRecorder {
      static isTypeSupported = () => true;
      state: "inactive" | "recording" | "paused" = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      constructor() {
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        instance = this;
      }
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
      }
    }

    vi.stubGlobal("MediaRecorder", SilentErrorRecorder);
    const handle = startWalkthroughRecorder({
      stream: {} as MediaStream,
      recordingId: "error-no-stop",
    });

    let settled = false;
    const stopping = handle.finish().then((result) => {
      settled = true;
      return result;
    });
    instance.onerror?.({ error: { message: "Input lost" } });

    await vi.advanceTimersByTimeAsync(1_000);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(4_000);
    await expect(stopping).resolves.toEqual({
      ok: false,
      reason: "Input lost",
    });
  });
});

describe("PR 636 review finding #2: Deepgram keeps untimed utterances in order", () => {
  it("retains a trailing untimed utterance with estimated timing after its timed neighbour", async () => {
    const provider = vi.fn(async () => new Response(JSON.stringify({
      results: {
        channels: [{ alternatives: [{ transcript: "Front entry. Rear panel." }] }],
        utterances: [
          { start: 2.125, end: 3.5, transcript: "Front entry.", speaker: 0 },
          { transcript: "Rear panel." },
        ],
      },
    })));

    const result = await transcribeWithDeepgram({
      blob: new Blob(["synthetic audio"], { type: "audio/webm" }),
      env: { DEEPGRAM_API_KEY: "mock-fixture-value" },
      fetchImpl: provider,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.reason);
    expect(result.segments).toBeDefined();

    const cues = normalizeTranscriptCues(result.segments ?? []);
    expect(cues.map((cue) => cue.text)).toEqual(["Front entry.", "Rear panel."]);
    expect(cues[0]).toMatchObject({
      startMs: 2125,
      endMs: 3500,
      text: "Front entry.",
      speaker: "Speaker 1",
    });
    expect(cues[1]?.startMs).toBeGreaterThanOrEqual(3500);
    expect(cues[1]?.endMs).toBeGreaterThan(cues[1]?.startMs ?? 0);
  });

  it("estimates leading and middle untimed utterances between their timed neighbours", async () => {
    const provider = vi.fn(async () => new Response(JSON.stringify({
      results: {
        channels: [
          {
            alternatives: [
              { transcript: "Intro note. Front entry. Hallway check. Rear panel." },
            ],
          },
        ],
        utterances: [
          { transcript: "Intro note." },
          { start: 2, end: 3.5, transcript: "Front entry." },
          { transcript: "Hallway check.", speaker: 1 },
          { start: 90, end: 91.5, transcript: "Rear panel." },
        ],
      },
    })));

    const result = await transcribeWithDeepgram({
      blob: new Blob(["synthetic audio"], { type: "audio/webm" }),
      durationMs: 120_000,
      env: { DEEPGRAM_API_KEY: "mock-fixture-value" },
      fetchImpl: provider,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.reason);

    const cues = normalizeTranscriptCues(result.segments ?? []);
    expect(cues.map((cue) => cue.text)).toEqual([
      "Intro note.",
      "Front entry.",
      "Hallway check.",
      "Rear panel.",
    ]);
    expect(cues[0]?.startMs).toBeGreaterThanOrEqual(0);
    expect(cues[0]?.endMs).toBeLessThanOrEqual(2000);
    expect(cues[1]).toMatchObject({ startMs: 2000, endMs: 3500 });
    expect(cues[2]).toMatchObject({ speaker: "Speaker 2" });
    expect(cues[2]?.startMs).toBeGreaterThanOrEqual(3500);
    expect(cues[2]?.endMs).toBeLessThanOrEqual(90_000);
    expect(cues[3]).toMatchObject({ startMs: 90_000, endMs: 91_500 });
  });
});

describe("PR 636 review finding #3: Summary clears deadline timer and releases body on early HTTP error", () => {
  it("clears the deadline timer and cancels the unread body when Gemini returns HTTP 429", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    let capturedSignal: AbortSignal | undefined;
    const provider = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Response(new ReadableStream({ cancel }), { status: 429 });
    });

    const result = await generateMeetingIntelligence({
      transcript: "Replace the west door closer.",
      mode: "cloud",
      env: {
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        WALKTHROUGH_GEMINI_TIMEOUT_MS: "100",
        GEMINI_API_KEY: "mock-fixture-value",
      },
      fetchImpl: provider,
    });

    expect(result.provider).toBe("fallback");
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(capturedSignal?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(200);
    expect(capturedSignal?.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the deadline timer and cancels the unread body when OpenAI returns HTTP 429", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    let capturedSignal: AbortSignal | undefined;
    const provider = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Response(new ReadableStream({ cancel }), { status: 429 });
    });

    const result = await generateMeetingIntelligence({
      transcript: "Replace the west door closer.",
      mode: "cloud",
      env: {
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        WALKTHROUGH_NOTES_PROVIDER: "openai",
        WALKTHROUGH_OPENAI_TIMEOUT_MS: "100",
        OPENAI_API_KEY: "mock-fixture-value",
      },
      fetchImpl: provider,
      holdCredit: async () => async () => {},
    });

    expect(result.provider).toBe("fallback");
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(capturedSignal?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(200);
    expect(capturedSignal?.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
