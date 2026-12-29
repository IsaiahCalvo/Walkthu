// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const heicPhotoToJpeg = vi.fn();
vi.mock("./heic-photo", async (load) => ({ ...(await load<typeof import("./heic-photo")>()), heicPhotoToJpeg: (...a: unknown[]) => heicPhotoToJpeg(...a) }));

import { plainPicturePlan } from "./plain-picture-plan";
import { UNREADABLE_PICTURE } from "./plan-file-words";

describe("a plan is stored in a kind every app can draw", () => {
  beforeEach(() => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 3, height: 2, close() {} })));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage() {} } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done, type) => done(new Blob(["png"], { type })));
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    heicPhotoToJpeg.mockReset();
  });

  it("makes a HEIC photo a JPEG, .heif too", async () => {
    const jpeg = new File(["jpeg"], "IMG_1.jpg", { type: "image/jpeg" });
    heicPhotoToJpeg.mockResolvedValue(jpeg);
    for (const name of ["IMG_1.HEIC", "IMG_1.heif"]) {
      expect(await plainPicturePlan(new File(["x"], name))).toEqual({ file: jpeg });
    }
  });

  it("makes a WebP picture a PNG", async () => {
    const made = await plainPicturePlan(new File(["x"], "Level 1.webp", { type: "image/webp" }));
    expect("file" in made && [made.file.name, made.file.type]).toEqual(["Level 1.png", "image/png"]);
  });

  it("says so when the picture can't be read", async () => {
    heicPhotoToJpeg.mockRejectedValue(new Error("not a HEIC"));
    expect(await plainPicturePlan(new File(["x"], "a.heic"))).toEqual({ error: UNREADABLE_PICTURE });
  });

  it("refuses a picture the page could only show as a blank sheet", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => { throw new DOMException("The source image could not be decoded.", "InvalidStateError"); }));
    expect(await plainPicturePlan(new File(["x"], "half.jpg", { type: "image/jpeg" }))).toEqual({ error: UNREADABLE_PICTURE });
  });

  it("goes by what is in the file: a JPEG called .HEIC stays a JPEG", async () => {
    const made = await plainPicturePlan(new File([Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])], "IMG_1.HEIC", { type: "image/heic" }));
    expect("file" in made && [made.file.name, made.file.type]).toEqual(["IMG_1.jpg", "image/jpeg"]);
    expect(heicPhotoToJpeg).not.toHaveBeenCalled();
  });

  // KAL-1016: the place went on into every export and share link of the walk.
  it("takes out where a photo was taken before it is a plan", async () => {
    const exif = "Exif\0\0II*\0\x08\0\0\0\x01\0\x25\x88\x04\0\x01\0\0\0\x1a\0\0\0\0\0\0\0\x01\0\x01\0\x02\0\x02\0\0\0N\0\0\0\0\0\0\0";
    const text = `\xff\xd8\xff\xe1\0${String.fromCharCode(exif.length + 2)}${exif}\xff\xda\0\x02\xff\xd9`;
    const photo = new File([Uint8Array.from(text, (letter) => letter.charCodeAt(0))], "site.jpg", { type: "image/jpeg" });
    const made = await plainPicturePlan(photo);
    if ("error" in made) throw new Error(made.error);
    const out = String.fromCharCode(...new Uint8Array(await made.file.arrayBuffer()));
    expect(made.file.name).toBe("site.jpg");
    expect(text).toContain("N\0\0\0");
    expect(out).not.toContain("N\0\0\0");
  });

  it("leaves every other file, and an empty one, as it is", async () => {
    for (const file of [new File(["x"], "a.pdf"), new File(["x"], "a.jpg"), new File([], "a.heic")]) {
      expect(await plainPicturePlan(file)).toEqual({ file });
    }
  });
});
