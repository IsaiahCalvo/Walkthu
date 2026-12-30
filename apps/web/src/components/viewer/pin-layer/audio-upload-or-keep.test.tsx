// @vitest-environment jsdom

import "fake-indexeddb/auto";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countPendingMedia, listPendingMedia, renamePendingMediaNode } from "@/lib/pending-media";
import { uploadPinAudio } from "@/lib/pin-audio";
import { AudioCarousel } from "./audio-carousel";
import { uploadOrKeepAudio } from "./audio-upload-or-keep";
import { flushPendingMedia } from "./media-upload-or-keep";
import { splitPendingUploads } from "./pin-state-media";
import { getNodeContentDetails } from "./pin-layer-model";
import type { PendingMediaUpload } from "./pin-state";

vi.mock("@/app/actions/media-actions", () => ({
  getSignedReadUrlForMediaAssetAction: vi.fn(async () => ({ ok: true, signedReadUrl: "https://example.test/a" })),
  deleteAudioAction: vi.fn(),
}));
vi.mock("@/lib/pin-audio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pin-audio")>()),
  uploadPinAudio: vi.fn(),
}));

const upload = vi.mocked(uploadPinAudio);
const offline = { ok: false as const, reason: "No.", code: "transport" as const, transient: true };
const saved = { ok: true as const, audioId: "a-1", createdDuringRecordingId: null, createdDuringRecordingStartedAt: null };
const walk = () => `walk-${Math.random()}`;
const clip = (nodeId = "node-1") => ({
  nodeId,
  blob: new Blob(["said in the closet"], { type: "audio/webm;codecs=opus" }),
  fileName: "recording-5.webm",
  fileType: "audio/webm;codecs=opus",
  durationMs: 4200,
  capturedAtMs: 5,
});

beforeEach(() => {
  URL.createObjectURL ??= () => "blob:x";
  URL.revokeObjectURL ??= () => undefined;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("audio put on a Node with no connection (KAL-1017)", () => {
  it("keeps the clip on the device, shows it waiting, and sends it once later", async () => {
    const walkthroughId = walk();
    const dispatch = vi.fn();
    upload.mockResolvedValueOnce(offline);
    expect(await uploadOrKeepAudio({ dispatch, walkthroughId, clip: clip(), localId: "l-1" })).toEqual({ state: "kept" });
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "MEDIA_UPLOAD_STARTED",
        pinId: "node-1",
        upload: expect.objectContaining({ localId: "l-1", kind: "audio", status: "waiting" }),
      }),
    );
    const [kept] = await listPendingMedia(walkthroughId);
    expect(kept).toMatchObject({ kind: "audio", nodeId: "node-1", durationMs: 4200, capturedAtMs: 5 });
    expect(kept.file).toMatchObject({ name: "recording-5.webm", type: "audio/webm" });

    // Still no connection: it stays.
    upload.mockResolvedValueOnce(offline);
    expect(await flushPendingMedia(walkthroughId, dispatch)).toBe(0);
    expect(await countPendingMedia(walkthroughId)).toBe(1);

    dispatch.mockClear();
    upload.mockResolvedValueOnce(saved);
    expect(await flushPendingMedia(walkthroughId, dispatch)).toBe(1);
    expect(upload).toHaveBeenLastCalledWith(
      expect.objectContaining({ nodeId: "node-1", fileName: "recording-5.webm", fileType: "audio/webm", durationMs: 4200, fromMediaId: kept.localId }),
    );
    expect(await countPendingMedia(walkthroughId)).toBe(0);
    expect(dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      "MEDIA_UPLOAD_RETRY",
      "MEDIA_UPLOAD_CONFIRMED",
      "MEDIA_UPLOAD_DISMISSED",
    ]);
  });

  it("keeps a clip for a Node that has no saved id yet, without asking the server", async () => {
    const walkthroughId = walk();
    const dispatch = vi.fn();
    expect(await uploadOrKeepAudio({ dispatch, walkthroughId, clip: clip("optimistic-9") })).toEqual({ state: "kept" });
    expect(upload).not.toHaveBeenCalled();
    expect(await flushPendingMedia(walkthroughId, dispatch)).toBe(0);
    expect(await countPendingMedia(walkthroughId)).toBe(1);
  });

  it("sends a file whose Node was saved during a run right behind it", async () => {
    const walkthroughId = walk();
    const dispatch = vi.fn();
    upload.mockResolvedValueOnce(offline);
    await uploadOrKeepAudio({ dispatch, walkthroughId, clip: clip(), localId: "l-a" });
    await uploadOrKeepAudio({ dispatch, walkthroughId, clip: clip("optimistic-9"), localId: "l-b" });
    let answer = (_: typeof saved) => {};
    upload.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    upload.mockResolvedValueOnce(saved);
    const first = flushPendingMedia(walkthroughId, dispatch);
    await vi.waitFor(() => expect(upload).toHaveBeenCalledTimes(2));

    await renamePendingMediaNode(walkthroughId, "optimistic-9", "node-9");
    const second = flushPendingMedia(walkthroughId, dispatch);
    answer(saved);
    expect(await first).toBe(1);
    expect(await second).toBe(2);
    expect(upload).toHaveBeenLastCalledWith(expect.objectContaining({ nodeId: "node-9" }));
    expect(await countPendingMedia(walkthroughId)).toBe(0);
  });

  it("says why a clip can never go up, and keeps nothing", async () => {
    const walkthroughId = walk();
    upload.mockResolvedValueOnce({ ok: false, reason: "This audio is empty. Try again.", code: "empty" });
    expect(await uploadOrKeepAudio({ dispatch: vi.fn(), walkthroughId, clip: clip() })).toEqual({
      state: "failed",
      reason: "This audio is empty. Try again.",
    });
    expect(
      await uploadOrKeepAudio({
        dispatch: vi.fn(),
        walkthroughId,
        clip: { ...clip("optimistic-9"), fileType: "text/plain" },
      }),
    ).toMatchObject({ state: "failed" });
    expect(await countPendingMedia(walkthroughId)).toBe(0);
  });
});

describe("a waiting clip on its Node", () => {
  const waiting: PendingMediaUpload = {
    localId: "l-1",
    fileName: "recording-5.webm",
    kind: "audio",
    status: "waiting",
    file: new File(["x"], "recording-5.webm", { type: "audio/webm" }),
  };
  const photo: PendingMediaUpload = { ...waiting, localId: "p-1", kind: "photo" };

  it("shows with the Node's audio, not its photos, and can be removed", () => {
    expect(splitPendingUploads([photo, waiting])).toEqual({ audio: [waiting], media: [photo] });
    const onRemove = vi.fn();
    render(<AudioCarousel items={[]} waiting={[waiting]} onRemoveWaiting={onRemove} />);
    expect(screen.getByTestId("audio-waiting-slide").textContent).toContain("Waiting to upload");
    expect(screen.getByText("1 / 1")).toBeTruthy();
    fireEvent.click(screen.getByTestId("audio-delete"));
    fireEvent.click(screen.getByTestId("audio-delete-confirm-button"));
    expect(onRemove).toHaveBeenCalledWith("l-1");
  });

  it("comes on show when it is added, unless another clip plays", () => {
    const saved = [1, 2].map((n) => ({
      id: `s-${n}`,
      kind: "audio" as const,
      node_id: "n",
      captured_at_ms: n,
      storage_path: `p${n}`,
      signedUrl: "https://example.test/a",
    }));
    const view = render(<AudioCarousel items={saved} />);
    fireEvent.click(screen.getByLabelText("Previous audio"));
    expect(screen.getByText("1 / 2")).toBeTruthy();
    view.rerender(<AudioCarousel items={saved} waiting={[waiting]} />);
    expect(screen.getByText("3 / 3")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Previous audio"));
    vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockReturnValue(false);
    view.rerender(<AudioCarousel items={saved} waiting={[waiting, { ...waiting, localId: "l-2" }]} />);
    expect(screen.getByText("2 / 4")).toBeTruthy();
    vi.restoreAllMocks();
  });

  it("counts when the Node is deleted, so a press asks first", () => {
    expect(
      getNodeContentDetails({
        pinId: "n",
        nodeMedia: {},
        nodeAudio: {},
        nodeNotes: {},
        nodeContentAuditComplete: true,
        confirmedMedia: new Map(),
        deletedMediaIds: new Set(),
        recentNoteText: new Map(),
        pendingUploads: [photo, waiting],
      }),
    ).toEqual({ hasContent: true, attachedContent: ["1 audio file", "1 media item"] });
  });
});
