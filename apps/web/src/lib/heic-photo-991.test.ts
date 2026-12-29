// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #991: Plot and most browsers can't draw HEIC, so a Node photo picked on the
// web as HEIC goes up as a JPEG, the same as the phone's photos.

const decode = vi.fn();
vi.mock("@/vendor/survey-viewer/src/utils/heicPhoto.js", async (load) => ({
  ...(await load<object>()),
  decodePicture: (...args: unknown[]) => decode(...args),
}));

const prepPin = vi.fn();
const prepWalk = vi.fn();
vi.mock("@/app/actions/media-actions", () => ({
  createSignedUploadUrlForPinMediaAction: (...a: unknown[]) => prepPin(...a),
  createSignedUploadUrlForWalkthroughMediaAction: (...a: unknown[]) => prepWalk(...a),
  attachMediaAction: vi.fn(),
  deleteMediaAction: vi.fn(async () => ({ ok: true })),
  finalizeWalkthroughMediaAction: vi.fn(),
  getSignedReadUrlForMediaAssetAction: vi.fn(),
}));

import { drawablePhoto, isHeicPhoto, jpegNameFor } from "./heic-photo";
import { uploadPinMedia, uploadWalkthroughMedia } from "./pin-media";

const toBlobQuality: unknown[] = [];

beforeEach(() => {
  decode.mockResolvedValue({ width: 2, height: 1, close: () => {} });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () =>
      ({
        drawImage: () => {},
      }) as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    cb: BlobCallback,
    type?: string,
    quality?: unknown,
  ) {
    toBlobQuality.push(quality);
    cb(new Blob(["jpeg"], { type }));
  });
  prepPin.mockResolvedValue({ ok: false, reason: "stop here" });
  prepWalk.mockResolvedValue({ ok: false, reason: "stop here" });
});

afterEach(() => {
  vi.restoreAllMocks();
  decode.mockReset();
  prepPin.mockReset();
  prepWalk.mockReset();
  toBlobQuality.length = 0;
});

const heic = () => new File(["heic"], "IMG_0042.HEIC", { type: "image/heic" });

describe("#991 HEIC Node photos go up as JPEG", () => {
  it("knows a HEIC by its type or its name", () => {
    expect(isHeicPhoto(heic())).toBe(true);
    expect(isHeicPhoto(new File(["x"], "a.heif", { type: "" }))).toBe(true);
    expect(isHeicPhoto(new File(["x"], "a.jpg", { type: "image/jpeg" }))).toBe(false);
    expect(jpegNameFor("IMG_0042.HEIC")).toBe("IMG_0042.jpg");
  });

  it("turns a HEIC into a JPEG at the phone camera's quality", async () => {
    const out = await drawablePhoto(heic());
    expect(out.type).toBe("image/jpeg");
    expect(out.name).toBe("IMG_0042.jpg");
    expect(toBlobQuality).toEqual([0.82]);
  });

  it("leaves a JPEG alone and keeps a HEIC that won't decode", async () => {
    const jpeg = new File(["x"], "a.jpg", { type: "image/jpeg" });
    expect(await drawablePhoto(jpeg)).toBe(jpeg);
    expect(decode).not.toHaveBeenCalled();

    vi.spyOn(console, "warn").mockImplementation(() => {});
    decode.mockRejectedValueOnce(new Error("bad file"));
    const original = heic();
    expect(await drawablePhoto(original)).toBe(original);
  });

  it("asks to upload a JPEG when a Node photo is HEIC", async () => {
    await uploadPinMedia({ nodeId: "node-1", file: heic() });
    expect(prepPin).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "photo", fileName: "IMG_0042.jpg", fileType: "image/jpeg" }),
    );
  });

  it("does the same for a walk-wide photo", async () => {
    await uploadWalkthroughMedia({ walkthroughId: "walk-1", file: heic() });
    expect(prepWalk).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "photo", fileName: "IMG_0042.jpg", fileType: "image/jpeg" }),
    );
  });

  it("never touches a video", async () => {
    const video = new File(["v"], "clip.mov", { type: "video/quicktime" });
    await uploadPinMedia({ nodeId: "node-1", file: video });
    expect(decode).not.toHaveBeenCalled();
    expect(prepPin).toHaveBeenCalledWith(expect.objectContaining({ kind: "video", fileName: "clip.mov" }));
  });
});

describe("a photo whose end is missing", () => {
  const jpeg = (...end: number[]) =>
    new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda, 0, 4, 0, 0, 1, 2, 3, 4, ...end])], "roof.jpg", { type: "image/jpeg" });

  it("is refused in words before anything is sent", async () => {
    const answer = "“roof.jpg” is not a picture, or the file is damaged.";
    expect(await uploadPinMedia({ nodeId: "n1", file: jpeg() })).toMatchObject({ ok: false, reason: answer });
    expect(await uploadWalkthroughMedia({ walkthroughId: "w1", file: jpeg() })).toMatchObject({ ok: false, reason: answer });
    expect(prepPin).not.toHaveBeenCalled();
    expect(prepWalk).not.toHaveBeenCalled();
  });

  it("a whole one goes on to the upload", async () => {
    await uploadPinMedia({ nodeId: "n1", file: jpeg(0xff, 0xd9) });
    expect(prepPin).toHaveBeenCalled();
  });
});
