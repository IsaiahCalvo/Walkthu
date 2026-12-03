import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/audio-actions", () => ({
  createWalkthroughRecordingUploadUrlAction: vi.fn(),
  attachWalkthroughRecordingStoragePathAction: vi.fn(),
}));

import { startWalkthroughRecorder } from "./walkthrough-audio";
import { billableResponseJsonRecord, fetchBillableProvider } from "./billable-provider-fetch";
import { transcribeWithDeepgram } from "./deepgram-transcription-provider";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("#625 walkthrough-audio stop edge cases", () => {
  it("bounds finish() when MediaRecorder.stop never emits onstop", async () => {
    vi.useFakeTimers();
    class HungStopRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = "recording";
        this.ondataavailable?.({ data: new Blob(["partial audio"]) });
      }
      stop() {
        // Deliberately never emits onstop or transitions to inactive.
      }
    }
    vi.stubGlobal("MediaRecorder", HungStopRecorder);
    const handle = startWalkthroughRecorder({
      stream: {} as MediaStream,
      recordingId: "hung-stop",
    });

    let result: unknown = null;
    const done = handle.finish().then((value) => {
      result = value;
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    expect(result).toMatchObject({ ok: true, mimeType: "audio/webm" });
  });

  it("returns the recorder error when onerror fires with no captured audio", async () => {
    class ErrorRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      start() {
        this.state = "recording";
        this.state = "inactive";
        this.onerror?.({ error: { message: "Microphone disconnected" } });
      }
      stop() {}
    }
    vi.stubGlobal("MediaRecorder", ErrorRecorder);
    const handle = startWalkthroughRecorder({
      stream: {} as MediaStream,
      recordingId: "error-take",
    });

    await expect(handle.finish()).resolves.toEqual({
      ok: false,
      reason: "Microphone disconnected",
    });
  });
});

describe("#629 billable-provider-fetch body timeout", () => {
  it("cancels a stalled stream even when the stream ignores init.signal", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const fetchImpl = vi.fn(async () => {
      const body = new ReadableStream({
        start() {},
        cancel,
      });
      return new Response(body, { headers: { "content-type": "application/json" } });
    });

    const response = await fetchBillableProvider({
      fetchImpl,
      url: "https://example.invalid/ai",
      timeoutMs: 100,
    });
    const read = billableResponseJsonRecord(response).then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );
    await vi.advanceTimersByTimeAsync(150);
    await expect(read).resolves.toBe("Billable provider request timed out.");
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});

describe("#631 deepgram-transcription-provider missing timing fallback", () => {
  it("omits segments when utterances are missing or lack finite timestamps", async () => {
    const provider = vi.fn(async () => new Response(JSON.stringify({
      results: {
        channels: [{ alternatives: [{ transcript: "Plain transcript only." }] }],
        utterances: [{ transcript: "Missing times." }],
      },
    })));
    const result = await transcribeWithDeepgram({
      blob: new Blob(["audio"], { type: "audio/webm" }),
      env: { DEEPGRAM_API_KEY: "mock-fixture-value" },
      fetchImpl: provider,
    });
    expect(result).toEqual({
      ok: true,
      text: "Plain transcript only.",
      provider: "cloud",
      providerName: "deepgram",
      model: "nova-3",
    });
  });
});
