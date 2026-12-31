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
import { countPendingMedia, listPendingMedia, walksWithPendingMedia } from "./pending-media";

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

/** What lies in the store itself, waiting or not. */
const storedRow = (localId: string) =>
  new Promise<unknown>((resolve, reject) => {
    const open = indexedDB.open("walkthru-pending-media");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const row = open.result.transaction("media").objectStore("media").get(localId);
      row.onsuccess = () => {
        open.result.close();
        resolve(row.result);
      };
    };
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

  it("keeps the photo here from the start, and counts it as waiting only once its page has closed", async () => {
    // Another tab's locks: "held" while the page that sends the photo is open.
    let held: string[] = [];
    vi.stubGlobal("navigator", {
      onLine: true,
      locks: {
        request: async (name: string, options: unknown, run?: (lock: object) => Promise<unknown>) => {
          held.push(name);
          await ((run ?? options) as (lock: object) => Promise<unknown>)({});
          held = held.filter((other) => other !== name);
        },
        query: async () => ({ held: held.map((name) => ({ name })) }),
      },
    });
    const send = FakeXhr.prototype.send;
    let land = () => {};
    FakeXhr.prototype.send = function (this: FakeXhr) {
      land = () => send.call(this);
    };
    try {
      const sent = add("w-closing");
      await vi.waitFor(() => expect(server.prep).toHaveBeenCalled());
      await vi.waitFor(async () => expect(await storedRow("w-closing-1")).toMatchObject({ leftAssetId: "asset-1" }));
      expect(await listPendingMedia("w-closing")).toEqual([]);
      expect(await countPendingMedia("w-closing")).toBe(0);
      expect(await walksWithPendingMedia()).not.toContain("w-closing");

      land();
      await sent;
      await vi.waitFor(async () => expect(await storedRow("w-closing-1")).toBeUndefined());
      await vi.waitFor(() => expect(held).toEqual([]));
    } finally {
      FakeXhr.prototype.send = send;
    }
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
