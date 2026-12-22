// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
  createSignedUploadUrlForPinMediaAction: vi.fn(),
  attachAudioAction: vi.fn(),
  deleteMediaAction: vi.fn(),
}));
vi.mock("@/app/actions/media-actions", () => server);

import { clearMediaLeftovers } from "./media-leftovers";
import { uploadPinAudio } from "./pin-audio";

const offline = () => Promise.reject(new TypeError("Failed to fetch"));
let made = 0;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  made = 0;
  const prep = async () => ({ ok: true, mediaAssetId: `asset-${++made}`, uploadUrl: "https://put" });
  server.createSignedUploadUrlForPinMediaAction.mockImplementation(prep);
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
  it("takes the first copy of a voice clip back", async () => {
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
