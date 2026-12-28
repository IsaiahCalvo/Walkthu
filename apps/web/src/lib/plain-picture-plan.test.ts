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

  it("leaves every other file, and an empty one, as it is", async () => {
    for (const file of [new File(["x"], "a.pdf"), new File(["x"], "a.jpg"), new File([], "a.heic")]) {
      expect(await plainPicturePlan(file)).toEqual({ file });
    }
  });
});
