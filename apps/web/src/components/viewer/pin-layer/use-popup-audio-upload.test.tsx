// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import { uploadPinAudio } from "@/lib/pin-audio";
import { startAudioRecording, type AudioRecorderHandle } from "./audio-recorder";
import type { PinLayerAction } from "./pin-state";
import { usePopupAudioUpload } from "./use-popup-audio-upload";

vi.mock("@/app/actions/media-actions", () => ({
  getSignedReadUrlForMediaAssetAction: vi.fn(),
}));

vi.mock("@/lib/pin-audio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pin-audio")>()),
  uploadPinAudio: vi.fn(),
}));

vi.mock("./audio-recorder", () => ({
  formatDuration: vi.fn(() => "00:00"),
  startAudioRecording: vi.fn(),
}));

const uploadPinAudioMock = vi.mocked(uploadPinAudio);
const getSignedReadUrlMock = vi.mocked(getSignedReadUrlForMediaAssetAction);
const startAudioRecordingMock = vi.mocked(startAudioRecording);

const createObjectURLMock = vi.fn<(blob: Blob) => string>();
const revokeObjectURLMock = vi.fn<(url: string) => void>();

function AudioHarness({ dispatch }: { dispatch: (action: PinLayerAction) => void }) {
  const {
    audioAccept,
    audioCarouselRecording,
    audioError,
    audioFileInputRef,
    audioRecording,
    clearPendingAudioPreview,
    clearUploadedPendingAudioPreview,
    handleAudioFilePicked,
    pendingAudioPreview,
    startRecording,
    stopRecording,
  } = usePopupAudioUpload({
    nodeId: "node-1",
    dispatch,
  });

  return (
    <div>
      <input
        ref={audioFileInputRef}
        data-testid="audio-input"
        type="file"
        accept={audioAccept}
        onChange={handleAudioFilePicked}
      />
      <button type="button" onClick={startRecording}>
        Record
      </button>
      <button type="button" onClick={stopRecording}>
        Stop
      </button>
      <button type="button" onClick={audioCarouselRecording?.onPauseToggle}>
        Pause Toggle
      </button>
      <button type="button" onClick={clearPendingAudioPreview}>
        Clear
      </button>
      <button type="button" onClick={clearUploadedPendingAudioPreview}>
        Clear Uploaded
      </button>
      <div data-testid="recording">{String(audioRecording)}</div>
      <div data-testid="paused">{String(audioCarouselRecording?.paused ?? false)}</div>
      <div data-testid="pending-status">{pendingAudioPreview?.status ?? "none"}</div>
      <div data-testid="pending-file">{pendingAudioPreview?.fileName ?? "none"}</div>
      <div data-testid="pending-media">{pendingAudioPreview?.mediaId ?? "none"}</div>
      {audioError ? <div role="alert">{audioError}</div> : null}
    </div>
  );
}

function makeRecorder(): AudioRecorderHandle {
  let paused = false;
  const blob = new Blob(["recording"], { type: "audio/webm;codecs=opus" });
  return {
    stop: vi.fn().mockResolvedValue({
      blob,
      mimeType: "audio/webm;codecs=opus",
      fileExtension: "webm",
      durationMs: 1500,
    }),
    soFar: () => null,
    cancel: vi.fn(),
    pause: vi.fn(() => {
      paused = true;
    }),
    resume: vi.fn(() => {
      paused = false;
    }),
    isPaused: vi.fn(() => paused),
    getElapsedMs: vi.fn(() => 1500),
    getLevel: vi.fn(() => 0.42),
    readWaveform: vi.fn((out: Uint8Array<ArrayBuffer>) => out),
  };
}

describe("usePopupAudioUpload", () => {
  beforeEach(() => {
    let objectUrlId = 0;
    createObjectURLMock.mockImplementation(() => {
      objectUrlId += 1;
      return `blob:audio-${objectUrlId}`;
    });
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createObjectURLMock,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: revokeObjectURLMock,
    });
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      window.setTimeout(() => callback(performance.now()), 16),
    );
    vi.stubGlobal("cancelAnimationFrame", (handle: number) => {
      window.clearTimeout(handle);
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("uploads selected audio, confirms it, and clears the uploaded preview", async () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();
    const file = new File(["audio"], "voice.mp3", { type: "audio/mpeg" });
    uploadPinAudioMock.mockResolvedValue({
      ok: true,
      audioId: "audio-1",
      createdDuringRecordingId: "recording-1",
      createdDuringRecordingStartedAt: "2026-05-29T00:00:00.000Z",
    });
    getSignedReadUrlMock.mockResolvedValue({
      ok: true,
      signedReadUrl: "https://example.com/voice.mp3",
    });

    render(<AudioHarness dispatch={dispatch} />);
    fireEvent.change(screen.getByTestId("audio-input"), {
      target: { files: [file] },
    });

    expect(createObjectURLMock).toHaveBeenCalledWith(file);
    expect(screen.getByTestId("pending-file").textContent).toBe("voice.mp3");
    expect(screen.getByTestId("pending-status").textContent).toBe("uploading");
    await waitFor(() => {
      expect(uploadPinAudioMock).toHaveBeenCalledWith({
        nodeId: "node-1",
        blob: file,
        fileName: "voice.mp3",
        fileType: "audio/mpeg",
      });
    });
    await waitFor(() => {
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "MEDIA_UPLOAD_CONFIRMED",
          pinId: "node-1",
          localId: "audio-audio-1",
          record: expect.objectContaining({
            id: "audio-1",
            kind: "audio",
            node_id: "node-1",
            signedUrl: "https://example.com/voice.mp3",
          }),
        }),
      );
    });
    expect(screen.getByTestId("pending-status").textContent).toBe("uploaded");
    expect(screen.getByTestId("pending-media").textContent).toBe("audio-1");

    fireEvent.click(screen.getByRole("button", { name: "Clear Uploaded" }));
    expect(screen.getByTestId("pending-status").textContent).toBe("none");
    expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:audio-1");
  });

  it("saves what was said when the pop-up closes (KAL-1017)", async () => {
    const recorder = makeRecorder();
    startAudioRecordingMock.mockResolvedValue(recorder);
    uploadPinAudioMock.mockResolvedValue({ ok: false, reason: "Audio is over 50 MB.", code: "refused" } as unknown as Awaited<ReturnType<typeof uploadPinAudio>>);
    const toasts: { message: string; action?: { label: string; onClick: () => void } }[] = [];
    const hear = (event: Event) => toasts.push((event as CustomEvent).detail);
    window.addEventListener("app-toast", hear);
    const { unmount } = render(<AudioHarness dispatch={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Record" }));
    await waitFor(() => expect(startAudioRecordingMock).toHaveBeenCalled());
    await Promise.resolve();
    unmount();
    await waitFor(() => expect(toasts).toHaveLength(1));
    expect(recorder.cancel).not.toHaveBeenCalled();
    expect(uploadPinAudioMock).toHaveBeenCalledWith(expect.objectContaining({ nodeId: "node-1", durationMs: 1500 }));
    expect(toasts[0].message).toBe("Recording not saved. Audio is over 50 MB.");

    uploadPinAudioMock.mockResolvedValue({ ok: true, audioId: "audio-1", createdDuringRecordingId: null, createdDuringRecordingStartedAt: null });
    getSignedReadUrlMock.mockResolvedValue({ ok: true, signedReadUrl: "https://example.com/voice.mp3" });
    toasts[0].action?.onClick();
    await waitFor(() => expect(toasts.at(-1)?.message).toBe("Recording saved on the Node"));
    window.removeEventListener("app-toast", hear);
  });

  it("lets the microphone go when the pop-up closed before recording began", async () => {
    const recorder = makeRecorder();
    let start = (_: AudioRecorderHandle) => {};
    startAudioRecordingMock.mockReturnValue(new Promise((resolve) => { start = resolve; }));
    const { unmount } = render(<AudioHarness dispatch={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Record" }));
    unmount();
    start(recorder);
    await waitFor(() => expect(recorder.cancel).toHaveBeenCalled());
  });

  it("records audio, pauses and resumes, then uploads the stopped recording", async () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();
    const recorder = makeRecorder();
    startAudioRecordingMock.mockResolvedValue(recorder);
    uploadPinAudioMock.mockResolvedValue({
      ok: true,
      audioId: "audio-recorded",
      createdDuringRecordingId: null,
      createdDuringRecordingStartedAt: null,
    });
    getSignedReadUrlMock.mockResolvedValue({
      ok: true,
      signedReadUrl: "https://example.com/recording.webm",
    });

    render(<AudioHarness dispatch={dispatch} />);
    fireEvent.click(screen.getByRole("button", { name: "Record" }));

    await waitFor(() => {
      expect(screen.getByTestId("recording").textContent).toBe("true");
    });

    fireEvent.click(screen.getByRole("button", { name: "Pause Toggle" }));
    expect(recorder.pause).toHaveBeenCalled();
    expect(screen.getByTestId("paused").textContent).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Pause Toggle" }));
    expect(recorder.resume).toHaveBeenCalled();
    expect(screen.getByTestId("paused").textContent).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "Stop" }));

    await waitFor(() => {
      expect(recorder.stop).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(uploadPinAudioMock).toHaveBeenCalledWith(
        expect.objectContaining({
          nodeId: "node-1",
          fileName: expect.stringMatching(/^recording-\d+\.webm$/),
          fileType: "audio/webm;codecs=opus",
        }),
      );
    });
    await waitFor(() => {
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "MEDIA_UPLOAD_CONFIRMED",
          pinId: "node-1",
          localId: "audio-audio-recorded",
          record: expect.objectContaining({
            id: "audio-recorded",
            captured_at_ms: expect.any(Number),
            signedUrl: "https://example.com/recording.webm",
          }),
        }),
      );
    });
  });

  it("shows the permission message when microphone access is blocked", async () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();
    const error = new Error("denied");
    error.name = "NotAllowedError";
    startAudioRecordingMock.mockRejectedValue(error);

    render(<AudioHarness dispatch={dispatch} />);
    fireEvent.click(screen.getByRole("button", { name: "Record" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Microphone access blocked. Allow it in your browser settings to record here.",
    );
    expect(screen.getByTestId("recording").textContent).toBe("false");
  });

  it("marks the pending preview as failed when upload fails", async () => {
    const dispatch = vi.fn<(action: PinLayerAction) => void>();
    const file = new File(["audio"], "broken.wav", { type: "audio/wav" });
    uploadPinAudioMock.mockResolvedValue({
      ok: false,
      reason: "Upload failed",
      code: "transport",
    });

    render(<AudioHarness dispatch={dispatch} />);
    fireEvent.change(screen.getByTestId("audio-input"), {
      target: { files: [file] },
    });

    await waitFor(() => {
      expect(screen.getByTestId("pending-status").textContent).toBe("error");
    });
    expect(screen.getByRole("alert").textContent).toBe("Upload failed");
    expect(dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "MEDIA_UPLOAD_CONFIRMED" }),
    );
  });
});
