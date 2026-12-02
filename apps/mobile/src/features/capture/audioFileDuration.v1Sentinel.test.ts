import { describe, expect, it } from "vitest";
import { parseMp4DurationMs } from "./audioFileDuration";

function makeMvhdV1Mp4(timescale: number, high: number, low: number) {
  const bytes = new Uint8Array(48);
  const out = new DataView(bytes.buffer);
  out.setUint32(0, bytes.length);
  bytes.set(new TextEncoder().encode("moov"), 4);
  out.setUint32(8, 40);
  bytes.set(new TextEncoder().encode("mvhd"), 12);
  out.setUint8(16, 1);
  out.setUint32(36, timescale);
  out.setUint32(40, high);
  out.setUint32(44, low);
  return bytes;
}

describe("PR #638 review findings — MP4 mvhd version 1 unknown duration sentinel", () => {
  it("Finding 9: treats all-ones version 1 duration as unknown and returns null", () => {
    expect(parseMp4DurationMs(makeMvhdV1Mp4(48_000, 0xffffffff, 0xffffffff))).toBeNull();
  });

  it("still decodes valid 64-bit version 1 durations above 32-bit range", () => {
    expect(parseMp4DurationMs(makeMvhdV1Mp4(48_000, 1, 48_000))).toBe(89_479_485);
  });
});
