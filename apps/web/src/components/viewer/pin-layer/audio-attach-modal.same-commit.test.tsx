// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadPinAudio } from "@/lib/pin-audio";
import { AudioAttachModal } from "./audio-attach-modal";

vi.mock("@/app/actions/media-actions", () => ({ getSignedReadUrlForMediaAssetAction: vi.fn() }));
vi.mock("@/lib/pin-audio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pin-audio")>()),
  uploadPinAudio: vi.fn(),
}));
vi.mock("./audio-recorder", () => ({ formatDuration: vi.fn(() => "00:00"), startAudioRecording: vi.fn() }));

// The failed-pick message and the freed Choose file button show together:
// never the message beside a button that is still busy (CI flake on master).
describe("AudioAttachModal failed pick", () => {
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

  it("never shows the message while the button is still busy", async () => {
    vi.mocked(uploadPinAudio).mockResolvedValue({ ok: false, reason: "Bad file.", code: "unsupported_format" });
    render(<AudioAttachModal open nodeId="node-1" onClose={vi.fn()} dispatch={vi.fn()} />);
    const seen: boolean[] = [];
    const observer = new MutationObserver(() => {
      if (screen.queryByRole("alert")) seen.push(screen.getByRole("button", { name: "Choose file" }).hasAttribute("disabled"));
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    const input = screen.getByTestId("audio-option-upload").querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [new File(["a"], "x.ogg", { type: "audio/ogg" })] } });
    await screen.findByRole("alert");
    await new Promise((r) => setTimeout(r, 50));
    observer.disconnect();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).not.toContain(true);
  });
});
