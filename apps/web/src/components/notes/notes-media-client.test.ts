import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadPrivateNotesMedia, normalizeNotesMediaFile, NOTES_MEDIA_MAX_BYTES, uploadNotesMedia, validateNotesMediaBlob,
} from "./notes-media-client";

const actions = vi.hoisted(() => ({ create: vi.fn(), finalize: vi.fn(), read: vi.fn(), remove: vi.fn() }));
vi.mock("@/app/actions/notes-media-actions", () => ({
  createNotesMediaUploadAction: actions.create, finalizeNotesMediaUploadAction: actions.finalize, getNotesMediaReadUrlAction: actions.read,
}));
vi.mock("@/app/actions/media-actions", () => ({ deleteMediaAction: actions.remove }));

const scope = { walkthroughId: "11111111-1111-4111-8111-111111111111", nodeId: "22222222-2222-4222-8222-222222222222" };
const mediaId = "33333333-3333-4333-8333-333333333333";
const nextMediaId = "44444444-4444-4444-8444-444444444444";
const file = () => new File(["audio bytes"], "voice.wav", { type: "audio/wav" });
const prep = (id = mediaId) => ({ ok: true, mediaAssetId: id, ref: `walkthru-media:${id}`, uploadUrl: `https://storage.test/upload/${id}` });
const finalize = (id = mediaId) => ({ ok: true, mediaAssetId: id, ref: `walkthru-media:${id}` });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(complete => { resolve = complete; });
  return { resolve, promise };
}

class FakeXHR {
  static requests: FakeXHR[] = [];
  static responses: number[] = [];
  upload = { onprogress: null as ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  timeout = 0;
  open = vi.fn();
  setRequestHeader = vi.fn();
  abort = vi.fn(() => this.onabort?.());
  send = vi.fn(() => {
    const status = FakeXHR.responses.shift();
    if (status !== undefined) queueMicrotask(() => this.complete(status));
  });
  constructor() { FakeXHR.requests.push(this); }
  complete(status: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded: 10, total: 10 });
    this.status = status;
    this.onload?.();
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  FakeXHR.requests = []; FakeXHR.responses = [];
  vi.stubGlobal("XMLHttpRequest", FakeXHR);
  actions.create.mockResolvedValue(prep());
  actions.finalize.mockResolvedValue(finalize());
  actions.remove.mockResolvedValue({ ok: true });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Notes media upload", () => {
  it("waits for signed PUT and scoped server verification before returning an insertable reference", async () => {
    const progress = vi.fn();
    const pending = uploadNotesMedia(scope, file(), new AbortController().signal, progress);
    await vi.waitFor(() => expect(FakeXHR.requests).toHaveLength(1));
    expect(actions.finalize).not.toHaveBeenCalled();
    expect(actions.create).toHaveBeenCalledWith({ scope, kind: "audio", fileName: "voice.wav", fileSize: 11, fileType: "audio/wav" });
    FakeXHR.requests[0].complete(200);
    const result = await pending;
    expect(actions.finalize).toHaveBeenCalledExactlyOnceWith({ scope, mediaAssetId: mediaId, kind: "audio" });
    expect(result.reference).toEqual({ sourceId: `walkthru-media:${mediaId}`, name: "voice.wav", type: "audio/wav", size: 11 });
    expect(progress.mock.calls.map(call => call[0])).toEqual([99, 100]);
    expect(actions.remove).not.toHaveBeenCalled();
  });

  it("obtains a fresh upload URL once after 403 and deletes only its abandoned attempt", async () => {
    actions.create.mockResolvedValueOnce(prep()).mockResolvedValueOnce(prep(nextMediaId));
    actions.finalize.mockResolvedValueOnce(finalize(nextMediaId));
    FakeXHR.responses = [403, 200];
    const result = await uploadNotesMedia(scope, file(), new AbortController().signal);
    expect(actions.create).toHaveBeenCalledTimes(2);
    expect(actions.remove).toHaveBeenCalledExactlyOnceWith({ mediaAssetId: mediaId });
    expect(actions.finalize).toHaveBeenCalledExactlyOnceWith({ scope, mediaAssetId: nextMediaId, kind: "audio" });
    expect(result.reference.sourceId).toBe(`walkthru-media:${nextMediaId}`);
    await result.discard?.(); await result.discard?.();
    expect(actions.remove).toHaveBeenCalledTimes(2);
    expect(actions.remove).toHaveBeenLastCalledWith({ mediaAssetId: nextMediaId });
  });

  it("cleans a newly prepared asset after cancellation while the server action is pending", async () => {
    const prepared = deferred<ReturnType<typeof prep>>();
    actions.create.mockReturnValueOnce(prepared.promise);
    const controller = new AbortController();
    const pending = uploadNotesMedia(scope, file(), controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    controller.abort(); prepared.resolve(prep());
    await rejected;
    expect(FakeXHR.requests).toHaveLength(0);
    expect(actions.finalize).not.toHaveBeenCalled();
    expect(actions.remove).toHaveBeenCalledExactlyOnceWith({ mediaAssetId: mediaId });
  });

  it("aborts transport and cleans its created asset without finalizing", async () => {
    const controller = new AbortController();
    const pending = uploadNotesMedia(scope, file(), controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await vi.waitFor(() => expect(FakeXHR.requests).toHaveLength(1));
    controller.abort();
    await rejected;
    expect(FakeXHR.requests[0].abort).toHaveBeenCalledOnce();
    expect(actions.finalize).not.toHaveBeenCalled();
    expect(actions.remove).toHaveBeenCalledExactlyOnceWith({ mediaAssetId: mediaId });
  });

  it("does not return a reference if cancellation arrives during finalization", async () => {
    const finished = deferred<ReturnType<typeof finalize>>();
    actions.finalize.mockReturnValueOnce(finished.promise);
    FakeXHR.responses = [200];
    const controller = new AbortController();
    const pending = uploadNotesMedia(scope, file(), controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await vi.waitFor(() => expect(actions.finalize).toHaveBeenCalledOnce());
    controller.abort(); finished.resolve(finalize());
    await rejected;
    expect(actions.remove).toHaveBeenCalledExactlyOnceWith({ mediaAssetId: mediaId });
  });

  it("cleans a failed verification and preserves its error for retry", async () => {
    actions.finalize.mockResolvedValueOnce({ ok: false, reason: "Uploaded bytes are not supported." });
    FakeXHR.responses = [200];
    await expect(uploadNotesMedia(scope, file(), new AbortController().signal)).rejects.toThrow("Uploaded bytes are not supported.");
    expect(actions.remove).toHaveBeenCalledExactlyOnceWith({ mediaAssetId: mediaId });
  });

  it("decodes image dimensions before preparing storage and revokes the temporary preview URL", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:temporary-image");
    class DecodedImage {
      naturalWidth = 1600; naturalHeight = 900;
      onload: (() => void) | null = null; onerror: (() => void) | null = null;
      set src(_url: string) { queueMicrotask(() => this.onload?.()); }
    }
    vi.stubGlobal("Image", DecodedImage);
    FakeXHR.responses = [200];
    const result = await uploadNotesMedia(scope, new File(["image bytes"], "photo.png", { type: "image/png" }), new AbortController().signal);
    expect(result.reference).toMatchObject({ width: 1600, height: 900, type: "image/png" });
    expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:temporary-image");
    expect(actions.create).toHaveBeenCalledWith(expect.objectContaining({ kind: "photo", scope }));
  });

  it("cancels an image decode without allocating a storage asset", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:temporary-image");
    class PendingImage {
      onload: (() => void) | null = null; onerror: (() => void) | null = null;
      set src(_url: string) {}
    }
    vi.stubGlobal("Image", PendingImage);
    const controller = new AbortController();
    const pending = uploadNotesMedia(scope, new File(["image bytes"], "photo.png", { type: "image/png" }), controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await rejected;
    expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:temporary-image");
    expect(actions.create).not.toHaveBeenCalled();
  });
});

describe("Notes media file and read validation", () => {
  it("normalizes empty MIME, permitted aliases and filenames while rejecting unsafe formats and sizes", () => {
    const normalized = normalizeNotesMediaFile(new File(["sound"], "bad\u0000/name.wav", { type: "audio/x-wav" }));
    expect(normalized.kind).toBe("audio");
    expect(normalized.file.type).toBe("audio/wav");
    expect(normalized.file.name).toBe("badname.wav");
    expect(normalizeNotesMediaFile(new File(["video"], "clip.mov")).file.type).toBe("video/quicktime");
    expect(() => normalizeNotesMediaFile(new File(["svg"], "drawing.svg", { type: "image/png" }))).toThrow("supported");
    expect(() => normalizeNotesMediaFile(new File(["heic"], "camera.heic"))).toThrow("JPEG or PNG");
    expect(() => normalizeNotesMediaFile(new File([], "empty.mp3"))).toThrow("nonempty");
    expect(() => normalizeNotesMediaFile({ size: NOTES_MEDIA_MAX_BYTES + 1 } as File)).toThrow("100 MB");
    expect(() => validateNotesMediaBlob(new Blob(["svg"], { type: "image/svg+xml" }))).toThrow("unsupported");
  });

  it("refreshes a private signed read URL once after 403 using the exact scope", async () => {
    const ref = `walkthru-media:${mediaId}`;
    actions.read.mockResolvedValueOnce({ ok: true, signedReadUrl: "https://storage.test/expired" })
      .mockResolvedValueOnce({ ok: true, signedReadUrl: "https://storage.test/fresh" });
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response(new Blob(["sound"], { type: "audio/wav" }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const blob = await loadPrivateNotesMedia(scope, ref, new AbortController().signal);
    expect(blob?.type).toBe("audio/wav");
    expect(actions.read).toHaveBeenCalledTimes(2);
    expect(actions.read).toHaveBeenNthCalledWith(2, { scope, ref });
    expect(fetch).toHaveBeenLastCalledWith("https://storage.test/fresh", expect.objectContaining({ credentials: "omit", redirect: "error" }));
  });

  it("rejects external or malformed native references before requesting a URL", async () => {
    const signal = new AbortController().signal;
    expect(await loadPrivateNotesMedia(scope, "https://example.test/audio.wav", signal)).toBeNull();
    expect(await loadPrivateNotesMedia(scope, "walkthru-media:invalid", signal)).toBeNull();
    expect(actions.read).not.toHaveBeenCalled();
  });
});
