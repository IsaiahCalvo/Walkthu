// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PHOTO_MAX_EDGE, PHOTO_SMALL_EDGE, photoWithinLimit, setPhotoSize } from "./photo-size";

const drawn: Array<[number, number]> = [];
let outBytes = 10;

function photo(width: number, height: number, type = "image/jpeg", name = "IMG_1.JPG") {
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width, height, close: () => {} })));
  return new File([new Uint8Array(5000)], name, { type });
}

beforeEach(() => {
  drawn.length = 0;
  outBytes = 10;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () =>
      ({ fillRect: () => {}, drawImage: (_i: unknown, _x: number, _y: number, w: number, h: number) => drawn.push([w, h]) }) as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb: BlobCallback, type?: string) =>
    cb(new Blob([new Uint8Array(outBytes)], { type })),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("sends a big phone photo at Survey's limit, in its own shape", async () => {
  const sent = await photoWithinLimit(photo(3024, 4032));
  expect(drawn).toEqual([[1920, PHOTO_MAX_EDGE]]);
  expect([sent.name, sent.type, sent.size]).toEqual(["IMG_1.jpg", "image/jpeg", 10]);
});

it("leaves a photo alone when it is small enough, a GIF, unreadable, or would grow", async () => {
  const small = photo(1600, 1200);
  expect(await photoWithinLimit(small)).toBe(small);
  const gif = photo(4000, 3000, "image/gif", "a.gif");
  expect(await photoWithinLimit(gif)).toBe(gif);
  const broken = photo(4000, 3000);
  vi.stubGlobal("createImageBitmap", vi.fn(async () => { throw new Error("no"); }));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(await photoWithinLimit(broken)).toBe(broken);
  const tight = photo(4000, 3000);
  outBytes = 6000;
  expect(await photoWithinLimit(tight)).toBe(tight);
});

it("sends a smaller one once Settings says so, and a full one again after", async () => {
  setPhotoSize("1200");
  await photoWithinLimit(photo(3024, 4032));
  setPhotoSize("2400");
  await photoWithinLimit(photo(3024, 4032));
  expect(drawn).toEqual([[1200, PHOTO_SMALL_EDGE], [1920, PHOTO_MAX_EDGE]]);
});
