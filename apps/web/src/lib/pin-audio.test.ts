import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/app/actions/media-actions", () => ({
  createSignedUploadUrlForPinMediaAction: vi.fn(),
  attachAudioAction: vi.fn(),
}));

import {
  ACCEPT_AUDIO,
  audioTypeFor,
  normalizeAudioMime,
  uploadPinAudio,
  validDurationMs,
} from "./pin-audio";
import {
  createSignedUploadUrlForPinMediaAction,
  attachAudioAction,
} from "@/app/actions/media-actions";

type MockFn = { mockResolvedValue: (v: unknown) => void; mock: { calls: unknown[][] } };

describe("normalizeAudioMime", () => {
  it("strips ;codecs= suffix", () => {
    expect(normalizeAudioMime("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(normalizeAudioMime("audio/mp4;codecs=mp4a.40.2")).toBe("audio/mp4");
  });

  it("passes bare types through unchanged", () => {
    expect(normalizeAudioMime("audio/webm")).toBe("audio/webm");
    expect(normalizeAudioMime("audio/mpeg")).toBe("audio/mpeg");
  });

  it("trims whitespace and lowercases", () => {
    expect(normalizeAudioMime("  Audio/WEBM ; codecs=opus")).toBe("audio/webm");
  });

  it("handles empty / nullish input safely", () => {
    expect(normalizeAudioMime("")).toBe("");
    expect(normalizeAudioMime(undefined as unknown as string)).toBe("");
  });
});

describe("audioTypeFor (Walkthu #361)", () => {
  it("keeps a type the browser gave that we know", () => {
    expect(audioTypeFor({ name: "a.mp3", type: "audio/mpeg" })).toBe("audio/mpeg");
    expect(audioTypeFor({ name: "a.m4a", type: "audio/x-m4a" })).toBe("audio/x-m4a");
  });

  it("reads the type from the name when the browser gave none", () => {
    expect(audioTypeFor({ name: "Site Walk.M4A", type: "" })).toBe("audio/mp4");
    expect(audioTypeFor({ name: "a.mp3", type: "application/octet-stream" })).toBe("audio/mpeg");
  });

  it("leaves an unknown file as it came, so the upload refuses it with a reason", () => {
    expect(audioTypeFor({ name: "notes.txt", type: "text/plain" })).toBe("text/plain");
  });

  it("offers .m4a and .mp3 by name in the file picker", () => {
    expect(ACCEPT_AUDIO.split(",")).toEqual(expect.arrayContaining([".m4a", ".mp3", "audio/x-m4a"]));
  });
});

describe("uploadPinAudio — codec-tagged MIME validation", () => {
  // Stub XHR so the upload PUT short-circuits without real network.
  const originalXHR = globalThis.XMLHttpRequest;

  beforeEach(() => {
    vi.clearAllMocks();
    (createSignedUploadUrlForPinMediaAction as unknown as MockFn).mockResolvedValue({
      ok: true,
      uploadUrl: "https://example.test/upload",
      mediaAssetId: "asset-1",
      storagePath: "walkthroughs/w/nodes/n/audio/asset-1.webm",
    });
    (attachAudioAction as unknown as MockFn).mockResolvedValue({ ok: true });

    class FakeXHR {
      upload = { onprogress: null as ((e: ProgressEvent) => void) | null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      ontimeout: (() => void) | null = null;
      status = 200;
      statusText = "OK";
      open() {}
      setRequestHeader() {}
      send() {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.XMLHttpRequest = FakeXHR as unknown as typeof XMLHttpRequest;
  });

  afterEach(() => {
    globalThis.XMLHttpRequest = originalXHR;
  });

  it("answers with a reason, never a throw, when the server can't be reached", async () => {
    vi.mocked(createSignedUploadUrlForPinMediaAction).mockRejectedValueOnce(new Error("network error"));
    await expect(
      uploadPinAudio({
        nodeId: "node-1",
        blob: new Blob(["speech"], { type: "audio/webm" }),
        fileName: "recording-1.webm",
        fileType: "audio/webm",
        durationMs: 3_000,
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Upload failed. Check your connection.",
      code: "transport",
      transient: true,
    });
  });

  it("finishes the clip a closed page left, and sends it afresh when it never landed", async () => {
    const clip = { nodeId: "node-1", blob: new Blob(["a"], { type: "audio/webm" }), fileName: "a.webm", fileType: "audio/webm", resumeAssetId: "left-1" };
    const onAsset = vi.fn();
    expect(await uploadPinAudio({ ...clip, onAsset })).toMatchObject({ ok: true, audioId: "left-1" });
    expect(createSignedUploadUrlForPinMediaAction).not.toHaveBeenCalled();
    vi.mocked(attachAudioAction).mockResolvedValueOnce({ ok: false, reason: "Audio not found." });
    expect(await uploadPinAudio({ ...clip, onAsset })).toMatchObject({ ok: true, audioId: "asset-1" });
    expect(onAsset.mock.calls).toEqual([["asset-1"]]);
  });

  it("accepts bare audio/webm", async () => {
    const result = await uploadPinAudio({
      nodeId: "node-1",
      blob: new Blob(["abc"], { type: "audio/webm" }),
      fileName: "rec.webm",
      fileType: "audio/webm",
    });
    expect(result).toEqual({ ok: true, audioId: "asset-1" });
  });

  it("accepts codec-tagged audio/webm;codecs=opus (the bug fix)", async () => {
    const result = await uploadPinAudio({
      nodeId: "node-1",
      blob: new Blob(["abc"], { type: "audio/webm;codecs=opus" }),
      fileName: "rec.webm",
      fileType: "audio/webm;codecs=opus",
    });
    expect(result).toEqual({ ok: true, audioId: "asset-1" });

    // Server must receive the normalized bare type, not the codec-tagged form.
    const prepCall = (createSignedUploadUrlForPinMediaAction as unknown as MockFn).mock.calls[0]?.[0] as {
      fileType: string;
    };
    expect(prepCall.fileType).toBe("audio/webm");
  });

  it("sends a live recording's length with the upload and announces it to Home (Walkthu #347)", async () => {
    (createSignedUploadUrlForPinMediaAction as unknown as MockFn).mockResolvedValue({
      ok: true,
      uploadUrl: "https://example.test/upload",
      mediaAssetId: "asset-1",
      storagePath: "walkthroughs/w/nodes/n/audio/asset-1.webm",
      walkthroughId: "walk-1",
    });
    const originalWindow = globalThis.window;
    const fakeWindow = new EventTarget();
    globalThis.window = fakeWindow as unknown as Window & typeof globalThis;
    const events: CustomEvent[] = [];
    const listener = (event: Event) => events.push(event as CustomEvent);
    fakeWindow.addEventListener("walkthrough.media.confirmed", listener);
    try {
      await uploadPinAudio({
        nodeId: "node-1",
        blob: new Blob(["abc"], { type: "audio/webm" }),
        fileName: "rec.webm",
        fileType: "audio/webm",
        durationMs: 4200.4,
      });
    } finally {
      fakeWindow.removeEventListener("walkthrough.media.confirmed", listener);
      globalThis.window = originalWindow;
    }
    const prepCall = (createSignedUploadUrlForPinMediaAction as unknown as MockFn).mock.calls[0]?.[0] as {
      durationMs?: number;
    };
    expect(prepCall.durationMs).toBe(4200);
    expect(events.map((event) => event.detail)).toEqual([
      {
        walkthroughId: "walk-1",
        nodeId: "node-1",
        mediaId: "asset-1",
        kind: "audio",
        durationMs: 4200,
      },
    ]);
  });

  it("rejects truly unsupported types with code unsupported_format", async () => {
    const result = await uploadPinAudio({
      nodeId: "node-1",
      blob: new Blob(["abc"], { type: "audio/flac" }),
      fileName: "rec.flac",
      fileType: "audio/flac",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("unsupported_format");
  });
});

describe("validDurationMs", () => {
  it("keeps whole ms between 1 ms and 24 hours", () => {
    expect(validDurationMs(1500.6)).toBe(1501);
    expect(validDurationMs(0)).toBeNull();
    expect(validDurationMs(-5)).toBeNull();
    expect(validDurationMs(Infinity)).toBeNull();
    expect(validDurationMs(Number.NaN)).toBeNull();
    expect(validDurationMs(25 * 60 * 60 * 1000)).toBeNull();
    expect(validDurationMs("12" as unknown)).toBeNull();
  });
});
