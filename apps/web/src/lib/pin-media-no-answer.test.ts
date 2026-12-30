// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
  prep: vi.fn(),
  attach: vi.fn(),
  remove: vi.fn(),
  url: vi.fn(),
}));
vi.mock("@/app/actions/media-actions", () => ({
  createSignedUploadUrlForPinMediaAction: server.prep,
  createSignedUploadUrlForWalkthroughMediaAction: vi.fn(),
  attachMediaAction: server.attach,
  deleteMediaAction: server.remove,
  finalizeWalkthroughMediaAction: vi.fn(),
  getSignedReadUrlForMediaAssetAction: server.url,
}));
vi.mock("@/lib/heic-photo", () => ({
  brokenPhotoReason: async () => null,
  drawablePhoto: async (file: File) => file,
}));

import { flushPendingMedia, uploadOrKeepMedia } from "@/components/viewer/pin-layer/media-upload-or-keep";
import { listPendingMedia } from "./pending-media";

const nodeId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const file = () => new File([new Uint8Array([1, 2, 3])], "door.jpg", { type: "image/jpeg" });
let putStatus: number[];

class FakeXhr {
  upload = {};
  status = 0;
  statusText = "";
  onload: (() => void) | null = null;
  open() {}
  setRequestHeader() {}
  send() {
    this.status = putStatus.shift() ?? 200;
    queueMicrotask(() => this.onload?.());
  }
}

beforeEach(() => {
  putStatus = [];
  let next = 0;
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  server.prep.mockImplementation(async () => ({
    ok: true,
    uploadUrl: "https://storage.invalid/put",
    mediaAssetId: `asset-${(next += 1)}`,
    createdDuringRecordingId: null,
    createdDuringRecordingStartedAt: null,
  }));
  server.attach.mockResolvedValue({ ok: true });
  server.remove.mockResolvedValue({ ok: true });
  server.url.mockResolvedValue({ ok: false, reason: "later" });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const add = (walkthroughId: string, dispatch = vi.fn()) =>
  uploadOrKeepMedia({ dispatch, walkthroughId, nodeId, localId: `${walkthroughId}-1`, file: file(), kind: "photo" }).then(
    () => dispatch,
  );

describe("a photo upload that gets no clear answer", () => {
  it("keeps the photo when storage is down for a moment, and sends it later", async () => {
    putStatus = [503, 503];
    const dispatch = await add("w-503");
    expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({ type: "MEDIA_UPLOAD_WAITING" }));
    expect(await listPendingMedia("w-503")).toHaveLength(1);
    expect(await flushPendingMedia("w-503", dispatch)).toBe(1);
    expect(await listPendingMedia("w-503")).toEqual([]);
    // A job file made here while it waited knew it by this id.
    expect(server.prep).toHaveBeenLastCalledWith(expect.objectContaining({ fromMediaId: "w-503-1" }));
  });

  it("does not add the photo twice when the last answer was lost", async () => {
    server.attach.mockRejectedValueOnce(new Error("Failed to fetch"));
    const dispatch = await add("w-lost");
    expect((await listPendingMedia("w-lost"))[0]?.leftAssetId).toBe("asset-1");
    expect(await flushPendingMedia("w-lost", dispatch)).toBe(1);
    // The photo already up there was finished; no second one was made.
    expect(server.prep).toHaveBeenCalledTimes(1);
    expect(server.attach).toHaveBeenLastCalledWith({ nodeId, mediaAssetId: "asset-1" });
    expect(await listPendingMedia("w-lost")).toEqual([]);
  });

  it("sends the photo afresh when the server never got the first one", async () => {
    server.attach.mockRejectedValueOnce(new Error("Failed to fetch"));
    const dispatch = await add("w-afresh");
    server.attach.mockResolvedValueOnce({ ok: false, reason: "Media asset not found." });
    expect(await flushPendingMedia("w-afresh", dispatch)).toBe(1);
    expect(server.prep).toHaveBeenCalledTimes(2);
    expect(await listPendingMedia("w-afresh")).toEqual([]);
  });

  it("still drops a photo the server refuses, and says so", async () => {
    server.prep.mockResolvedValueOnce({ ok: false, reason: "Storage is full." });
    const dispatch = await add("w-full");
    expect(dispatch).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: "MEDIA_UPLOAD_FAILED", error: "Storage is full." }),
    );
    expect(await listPendingMedia("w-full")).toEqual([]);
  });
});
