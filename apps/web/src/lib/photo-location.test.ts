import { describe, expect, it } from "vitest";
import { withoutPhotoLocation } from "./photo-location";

/** A TIFF block with an orientation, a GPS list (latitude ref and value) and nothing else. */
function exif(little: boolean): Uint8Array {
  const view = new DataView(new ArrayBuffer(92));
  const u16 = (at: number, value: number) => view.setUint16(at, value, little);
  const u32 = (at: number, value: number) => view.setUint32(at, value, little);
  view.setUint16(0, little ? 0x4949 : 0x4d4d);
  u16(2, 42);
  u32(4, 8);
  u16(8, 2);
  [[0x0112, 3, 1], [0x8825, 4, 1]].forEach(([tag, type, count], i) => {
    u16(10 + i * 12, tag!);
    u16(12 + i * 12, type!);
    u32(14 + i * 12, count!);
  });
  u16(18, 6); // Orientation 6: the phone was held upright.
  u32(30, 38);
  u16(38, 2);
  u16(40, 1); u16(42, 2); u32(44, 2); view.setUint8(48, 78); // "N"
  u16(52, 2); u16(54, 5); u32(56, 3); u32(60, 68);
  [37, 1, 46, 1, 2994, 100].forEach((value, i) => u32(68 + i * 4, value));
  return new Uint8Array(view.buffer);
}

const text = (value: string) => new TextEncoder().encode(value);
const join = (...parts: Array<Uint8Array | number[]>) => new Uint8Array(parts.flatMap((part) => [...part]));

function jpeg(...app1: Uint8Array[]) {
  return join(
    [0xff, 0xd8],
    ...app1.map((body) => join([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255], body)),
    [0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9],
  );
}

async function strip(bytes: Uint8Array, type: string) {
  const file = new File([bytes as Uint8Array<ArrayBuffer>], "a", { type });
  const out = await withoutPhotoLocation(file);
  return { same: out === file, out, bytes: new Uint8Array(await out.arrayBuffer()) };
}

const indexOf = (bytes: Uint8Array, part: Uint8Array) => Buffer.from(bytes).indexOf(Buffer.from(part));

describe("withoutPhotoLocation (#1060)", () => {
  it.each([true, false])("blanks a JPEG's place and keeps its way up (little-endian %s)", async (little) => {
    const block = exif(little);
    const source = jpeg(join(text("Exif\0\0"), block));
    const { bytes, out } = await strip(source, "image/jpeg");
    expect(out.type).toBe("image/jpeg");
    expect(bytes).toHaveLength(source.length);
    expect(indexOf(source, block.subarray(68, 92))).toBeGreaterThan(0);
    expect(indexOf(bytes, block.subarray(68, 92))).toBe(-1);
    // Everything up to the GPS list, and the picture after it, is untouched.
    expect(bytes.subarray(0, 12 + 38)).toEqual(source.subarray(0, 12 + 38));
    expect(bytes.subarray(-9)).toEqual(source.subarray(-9));
  });

  it("blanks a WebP's place", async () => {
    const block = exif(true);
    const size = new Uint8Array(new Uint32Array([block.length]).buffer);
    const source = join(text("RIFF"), [0, 0, 0, 0], text("WEBPEXIF"), size, block);
    const { bytes } = await strip(source, "image/webp");
    expect(indexOf(bytes, block.subarray(68, 92))).toBe(-1);
  });

  it("blanks the copy an editor put in XMP", async () => {
    const xmp = text('http://ns.adobe.com/xap/1.0/\0<x exif:GPSLatitude="37,46.49N" tiff:Make="Cam"><exif:GPSLongitude>122,25W</exif:GPSLongitude></x>');
    const { bytes } = await strip(jpeg(xmp), "image/jpeg");
    const after = new TextDecoder().decode(bytes);
    expect(after).not.toMatch(/37,46|122,25/);
    expect(after).toContain('tiff:Make="Cam"');
    expect(after).toContain("</exif:GPSLongitude></x>");
  });

  it("leaves a photo with no place, another kind of file, and a broken one as they are", async () => {
    expect((await strip(jpeg(text("Exif\0\0")), "image/jpeg")).same).toBe(true);
    expect((await strip(jpeg(), "image/jpeg")).same).toBe(true);
    expect((await strip(text("GIF89a"), "image/gif")).same).toBe(true);
  });
});
