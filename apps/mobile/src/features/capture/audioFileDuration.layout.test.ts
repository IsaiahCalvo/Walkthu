import { describe, expect, it } from "vitest";
import {
  base64Bytes,
  mp4LayoutFromTopLevelTypes,
  readMp4TopLevelTypes,
} from "./audioFileDuration";

// Walkthu #939: a take cut off by the app being killed has ftyp and mdat
// but no moov, so nothing can play it.

function header(type: string, size: number, payloadBytes = 0): Uint8Array {
  const out = new Uint8Array(8 + payloadBytes);
  new DataView(out.buffer).setUint32(0, size, false);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  return out;
}

function largeHeader(type: string, size: number): Uint8Array {
  const out = new Uint8Array(16);
  const view = new DataView(out.buffer);
  view.setUint32(0, 1, false);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  view.setUint32(8, Math.floor(size / 2 ** 32), false);
  view.setUint32(12, size % 2 ** 32, false);
  return out;
}

function file(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function reader(bytes: Uint8Array) {
  const reads: Array<[number, number]> = [];
  return {
    reads,
    read: async (position: number, length: number) => {
      reads.push([position, length]);
      return bytes.slice(position, position + length);
    },
  };
}

function sized(type: string, size: number) {
  const out = new Uint8Array(size);
  out.set(header(type, size));
  return out;
}

describe("mp4LayoutFromTopLevelTypes (#939)", () => {
  it("calls an MP4 with its index finished", () => {
    expect(mp4LayoutFromTopLevelTypes(["ftyp", "mdat", "moov"])).toBe("finished");
    expect(mp4LayoutFromTopLevelTypes(["ftyp", "moov", "mdat"])).toBe("finished");
  });

  it("calls an MP4 with no index unfinished", () => {
    expect(mp4LayoutFromTopLevelTypes(["ftyp", "wide", "mdat"])).toBe("unfinished");
    expect(mp4LayoutFromTopLevelTypes(["ftyp"])).toBe("unfinished");
  });

  it("does not judge a file that is not an MP4", () => {
    expect(mp4LayoutFromTopLevelTypes([])).toBe("unknown");
    expect(mp4LayoutFromTopLevelTypes(["RIFF"])).toBe("unknown");
  });
});

describe("readMp4TopLevelTypes (#939)", () => {
  it("lists a finished take's boxes, reading headers only", async () => {
    const bytes = file(sized("ftyp", 28), sized("mdat", 4_000), sized("moov", 600));
    const { read, reads } = reader(bytes);
    await expect(readMp4TopLevelTypes("x", read, bytes.length)).resolves.toEqual([
      "ftyp",
      "mdat",
      "moov",
    ]);
    expect(reads.every(([, length]) => length <= 16)).toBe(true);
  });

  it("stops at an mdat left open-ended (size 0) by a killed recorder", async () => {
    const bytes = file(sized("ftyp", 28), sized("wide", 8), header("mdat", 0), new Uint8Array(5_000));
    const { read } = reader(bytes);
    const types = await readMp4TopLevelTypes("x", read, bytes.length);
    expect(types).toEqual(["ftyp", "wide", "mdat"]);
    expect(mp4LayoutFromTopLevelTypes(types)).toBe("unfinished");
  });

  it("stops when an mdat's size runs past the end of a cut-off file", async () => {
    const bytes = file(sized("ftyp", 28), header("mdat", 900_000), new Uint8Array(3_000));
    const { read } = reader(bytes);
    const types = await readMp4TopLevelTypes("x", read, bytes.length);
    expect(types).toEqual(["ftyp", "mdat"]);
    expect(mp4LayoutFromTopLevelTypes(types)).toBe("unfinished");
  });

  it("follows a 64-bit box size", async () => {
    const mdat = new Uint8Array(2_000);
    mdat.set(largeHeader("mdat", 2_000));
    const bytes = file(sized("ftyp", 28), mdat, sized("moov", 100));
    const { read } = reader(bytes);
    await expect(readMp4TopLevelTypes("x", read, bytes.length)).resolves.toEqual([
      "ftyp",
      "mdat",
      "moov",
    ]);
  });

  it("gives up on a broken box size instead of looping", async () => {
    const bytes = file(sized("ftyp", 28), header("junk", 3), new Uint8Array(40));
    const { read } = reader(bytes);
    await expect(readMp4TopLevelTypes("x", read, bytes.length)).resolves.toEqual(["ftyp", "junk"]);
  });
});

describe("base64Bytes", () => {
  it("decodes what the file reader hands back", () => {
    const original = Uint8Array.from([0, 0, 0, 28, 102, 116, 121, 112, 255, 1, 2]);
    const text = Buffer.from(original).toString("base64");
    expect(Array.from(base64Bytes(text))).toEqual(Array.from(original));
  });
});
