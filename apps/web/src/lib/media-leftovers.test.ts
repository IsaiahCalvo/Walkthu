// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
  createSignedUploadUrlForPinMediaAction: vi.fn(),
  createSignedUploadUrlForWalkthroughMediaAction: vi.fn(),
  attachMediaAction: vi.fn(),
  attachAudioAction: vi.fn(),
  deleteMediaAction: vi.fn(),
  finalizeWalkthroughMediaAction: vi.fn(),
  getSignedReadUrlForMediaAssetAction: vi.fn(),
}));
vi.mock("@/app/actions/media-actions", () => server);
vi.mock("@/lib/heic-photo", () => ({ drawablePhoto: async (file: File) => file }));
vi.mock("@/lib/photo-location", () => ({ withoutPhotoLocation: async (file: File) => file }));

import { clearMediaLeftovers } from "./media-leftovers";
import { uploadPinAudio } from "./pin-audio";
import { uploadPinMedia, uploadWalkthroughMedia } from "./pin-media";

const offline = () => Promise.reject(new TypeError("Failed to fetch"));
const photo = () => new File(["x"], "door.jpg", { type: "image/jpeg" });
let made = 0;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  made = 0;
  const prep = async () => ({ ok: true, mediaAssetId: `asset-${++made}`, uploadUrl: "https://put" });
  server.createSignedUploadUrlForPinMediaAction.mockImplementation(prep);
  server.createSignedUploadUrlForWalkthroughMediaAction.mockImplementation(prep);
  server.deleteMediaAction.mockResolvedValue({ ok: true });
  // The file itself always goes up here: what fails is the step after it.
  vi.stubGlobal("XMLHttpRequest", class {
    upload = {};
    status = 200;
    onload: (() => void) | null = null;
    open() {}
    setRequestHeader() {}
    send() { queueMicrotask(() => this.onload?.()); }
  });
});

describe("a file that went up but was never confirmed", () => {
  it("takes the first copy back before a Node photo is sent again", async () => {
    server.attachMediaAction.mockImplementation(offline);
    server.deleteMediaAction.mockImplementation(offline);
    expect(await uploadPinMedia({ nodeId: "n", file: photo() })).toMatchObject({ ok: false, code: "transport" });

    server.attachMediaAction.mockResolvedValue({ ok: true });
    server.deleteMediaAction.mockReset().mockResolvedValue({ ok: true });
    expect(await uploadPinMedia({ nodeId: "n", file: photo() })).toMatchObject({ ok: true, mediaAssetId: "asset-2" });
    expect(server.deleteMediaAction.mock.calls).toEqual([[{ mediaAssetId: "asset-1" }]]);
    expect(server.deleteMediaAction.mock.invocationCallOrder[0])
      .toBeLessThan(server.createSignedUploadUrlForPinMediaAction.mock.invocationCallOrder[1]!);
  });

  it("does the same for a photo of the whole walk", async () => {
    server.finalizeWalkthroughMediaAction.mockImplementation(offline);
    expect(await uploadWalkthroughMedia({ walkthroughId: "w", file: photo() })).toMatchObject({ code: "transport" });
    expect(server.deleteMediaAction).toHaveBeenCalledWith({ mediaAssetId: "asset-1" });

    server.finalizeWalkthroughMediaAction.mockResolvedValue({ ok: false, reason: "No room." });
    expect(await uploadWalkthroughMedia({ walkthroughId: "w", file: photo() })).toMatchObject({ reason: "No room." });
    expect(server.deleteMediaAction).toHaveBeenLastCalledWith({ mediaAssetId: "asset-2" });
  });

  it("does the same for a voice clip", async () => {
    server.attachAudioAction.mockImplementation(offline);
    const clip = { nodeId: "n", blob: new Blob(["x"]), fileName: "a.webm", fileType: "audio/webm", durationMs: 1000 };
    expect(await uploadPinAudio(clip)).toMatchObject({ ok: false, code: "transport" });
    expect(server.deleteMediaAction).toHaveBeenCalledWith({ mediaAssetId: "asset-1" });
  });

  it("forgets a copy the server no longer has", async () => {
    localStorage.setItem("walkthru.media-leftovers", '["gone"]');
    server.deleteMediaAction.mockResolvedValue({ ok: false, reason: "Media not found." });
    await clearMediaLeftovers();
    await clearMediaLeftovers();
    expect(server.deleteMediaAction).toHaveBeenCalledTimes(1);
  });

  it("asks again when the server only had a bad moment", async () => {
    localStorage.setItem("walkthru.media-leftovers", '["slow"]');
    server.deleteMediaAction.mockResolvedValue({ ok: false, reason: "Couldn\u2019t delete the file. Try again." });
    await clearMediaLeftovers();
    await clearMediaLeftovers();
    expect(server.deleteMediaAction).toHaveBeenCalledTimes(2);
  });
});
