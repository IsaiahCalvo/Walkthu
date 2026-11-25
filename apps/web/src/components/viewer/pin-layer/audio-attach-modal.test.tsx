// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import { uploadPinAudio } from "@/lib/pin-audio";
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
      reason: "Audio must be mp3, mp4/m4a, wav, or webm.",
      code: "unsupported_format",
    });
    const onClose = vi.fn();
    render(<AudioAttachModal open nodeId="node-1" onClose={onClose} dispatch={vi.fn()} />);

    pick(new File(["abc"], "notes.ogg", { type: "audio/ogg" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn’t add notes.ogg. Audio must be mp3, mp4/m4a, wav, or webm.");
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
});
