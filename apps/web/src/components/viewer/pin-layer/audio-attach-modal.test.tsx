// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import { uploadPinAudio } from "@/lib/pin-audio";
import { startAudioRecording } from "./audio-recorder";
import { AudioAttachModal } from "./audio-attach-modal";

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

const uploadMock = vi.mocked(uploadPinAudio);
const signedUrlMock = vi.mocked(getSignedReadUrlForMediaAssetAction);

function pick(file: File) {
  const input = screen
    .getByTestId("audio-option-upload")
    .querySelector<HTMLInputElement>('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [file] } });
}

describe("AudioAttachModal file pick (Walkthu #361)", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows it is uploading, then puts the clip on the Node and closes", async () => {
    let finish: (value: Awaited<ReturnType<typeof uploadPinAudio>>) => void = () => {};
    uploadMock.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    signedUrlMock.mockResolvedValue({ ok: true, signedReadUrl: "https://example.test/a.m4a" });
    const dispatch = vi.fn();
    const onClose = vi.fn();
    render(<AudioAttachModal open nodeId="node-1" onClose={onClose} dispatch={dispatch} />);

    // Linux Chrome can give an .m4a no type; the name says what it is.
    pick(new File(["abc"], "walk.m4a", { type: "" }));

    expect(uploadMock).toHaveBeenCalledWith(
      expect.objectContaining({ nodeId: "node-1", fileName: "walk.m4a", fileType: "audio/mp4" }),
    );
    const choose = await screen.findByRole("button", { name: "Choose file" });
    await waitFor(() => expect(choose).toHaveAttribute("aria-busy", "true"));
    expect(choose).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Uploading…");
    expect(onClose).not.toHaveBeenCalled();

    finish({ ok: true, audioId: "audio-1", createdDuringRecordingId: null, createdDuringRecordingStartedAt: null });

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "MEDIA_UPLOAD_CONFIRMED",
        pinId: "node-1",
        record: expect.objectContaining({ id: "audio-1", kind: "audio" }),
      }),
    );
  });

  it("says when a pick fails, in the upload card, and stays open", async () => {
    uploadMock.mockResolvedValue({
      ok: false,
      reason: "Audio must be an MP3, M4A, MP4, WAV or WebM file.",
      code: "unsupported_format",
    });
    const onClose = vi.fn();
    render(<AudioAttachModal open nodeId="node-1" onClose={onClose} dispatch={vi.fn()} />);

    pick(new File(["abc"], "notes.ogg", { type: "audio/ogg" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn’t add notes.ogg. Audio must be an MP3, M4A, MP4, WAV or WebM file.");
    expect(screen.getByTestId("audio-option-upload")).toContainElement(alert);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Choose file" })).not.toBeDisabled();
  });

  it("says when the upload cannot reach Walkthru", async () => {
    uploadMock.mockRejectedValue(new Error("network"));
    render(<AudioAttachModal open nodeId="node-1" onClose={vi.fn()} dispatch={vi.fn()} />);

    pick(new File(["abc"], "walk.mp3", { type: "audio/mpeg" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t add walk.mp3. We couldn’t reach Walkthru.");
  });

  it("keeps a recording whose upload failed, and saves it when asked again", async () => {
    const blob = new Blob(["speech"], { type: "audio/webm" });
    vi.mocked(startAudioRecording).mockResolvedValue({
      stop: async () => ({ blob, mimeType: "audio/webm", fileExtension: "webm", durationMs: 4_000 }),
      cancel: vi.fn(),
      getElapsedMs: () => 0,
      getLevel: () => 0,
      readWaveform: vi.fn(),
    } as unknown as Awaited<ReturnType<typeof startAudioRecording>>);
    uploadMock.mockRejectedValueOnce(new Error("network"));
    const onClose = vi.fn();
    render(<AudioAttachModal open nodeId="node-1" onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    fireEvent.click(await screen.findByRole("button", { name: "End recording" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn’t reach Walkthru.");
    expect(onClose).not.toHaveBeenCalled();

    uploadMock.mockResolvedValue({
      ok: true, audioId: "audio-1", createdDuringRecordingId: null, createdDuringRecordingStartedAt: null,
    });
    fireEvent.click(await screen.findByRole("button", { name: "Save this recording" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(uploadMock).toHaveBeenLastCalledWith(expect.objectContaining({ nodeId: "node-1", blob, durationMs: 4_000 }));
  });

  it.each([[3_000, 1], [200, 0]])("closing it after %i ms of recording saves the sound %i times", async (elapsed, saves) => {
    const blob = new Blob(["speech"], { type: "audio/webm" });
    const cancel = vi.fn();
    vi.mocked(startAudioRecording).mockResolvedValue({
      stop: async () => ({ blob, mimeType: "audio/webm", fileExtension: "webm", durationMs: elapsed }),
      cancel,
      getElapsedMs: () => elapsed,
      getLevel: () => 0,
      readWaveform: vi.fn(),
    } as unknown as Awaited<ReturnType<typeof startAudioRecording>>);
    uploadMock.mockClear();
    uploadMock.mockResolvedValue({
      ok: true, audioId: "audio-1", createdDuringRecordingId: null, createdDuringRecordingStartedAt: null,
    });
    const onClose = vi.fn();
    render(<AudioAttachModal open nodeId="node-1" onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    await screen.findByRole("button", { name: "End recording" });
    fireEvent.click(screen.getByRole("button", { name: "Close add-audio dialog" }));
    expect(onClose).toHaveBeenCalled();
    await Promise.resolve();
    await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(saves));
    expect(cancel).toHaveBeenCalledTimes(1 - saves);
  });

  it("pauses and goes on, then ends", async () => {
    let paused = false;
    const recorder = {
      stop: vi.fn(async () => ({ blob: new Blob(["speech"]), mimeType: "audio/webm", fileExtension: "webm", durationMs: 4_000 })),
      cancel: vi.fn(),
      pause: vi.fn(() => { paused = true; }),
      resume: vi.fn(() => { paused = false; }),
      isPaused: () => paused,
      getElapsedMs: () => 4_000,
      getLevel: () => 0,
      readWaveform: vi.fn(),
    };
    vi.mocked(startAudioRecording).mockResolvedValue(recorder as unknown as Awaited<ReturnType<typeof startAudioRecording>>);
    render(<AudioAttachModal open nodeId="node-1" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    fireEvent.click(await screen.findByRole("button", { name: "Pause" }));
    expect(recorder.pause).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Paused")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(recorder.resume).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Paused")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "End recording" }));
    await waitFor(() => expect(recorder.stop).toHaveBeenCalledTimes(1));
  });

  it("offers only what works: record or upload", () => {
    render(<AudioAttachModal open nodeId="node-1" onClose={vi.fn()} />);
    expect(screen.queryByText(/Phase 5/)).toBeNull();
    expect(screen.getByText("Upload audio")).toBeInTheDocument();
  });
});
