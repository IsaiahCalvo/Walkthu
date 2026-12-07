import { describe, expect, it } from "vitest";
import {
  parseMp4DurationMs,
  resolveRecordedDurationMs,
} from "./audioFileDuration";

function box(type: string, payload: Uint8Array): Uint8Array {
  const size = 8 + payload.length;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  view.setUint32(0, size, false);
  for (let i = 0; i < 4; i += 1) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(payload, 8);
  return out;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function makeMvhdV0(timescale: number, duration: number): Uint8Array {
  const payload = new Uint8Array(24);
  const view = new DataView(payload.buffer);
  view.setUint8(0, 0); // version 0
  view.setUint32(12, timescale, false);
  view.setUint32(16, duration, false);
  return box("mvhd", payload);
}

function makeMvhdV1(timescale: number, duration: number): Uint8Array {
  const payload = new Uint8Array(36);
  const view = new DataView(payload.buffer);
  view.setUint8(0, 1); // version 1
  view.setUint32(20, timescale, false);
  view.setUint32(24, Math.floor(duration / 2 ** 32), false);
  view.setUint32(28, duration >>> 0, false);
  return box("mvhd", payload);
}

describe("audio file duration inspection (#634)", () => {
  it("parses duration from an M4A/MP4 mvhd v0 box even when moov follows mdat", () => {
    const file = concatBytes(
      box("ftyp", new Uint8Array([0x4d, 0x34, 0x41, 0x20])),
      box("mdat", new Uint8Array(128)),
      box("moov", makeMvhdV0(44_100, 185_220)),
    );

    expect(parseMp4DurationMs(file)).toBe(4_200);
  });

  it("parses duration from an M4A/MP4 mvhd v1 box", () => {
    const file = concatBytes(
      box("ftyp", new Uint8Array([0x4d, 0x34, 0x41, 0x20])),
      box("moov", makeMvhdV1(48_000, 48_000 * 90)),
    );

    expect(parseMp4DurationMs(file)).toBe(90_000);
  });

  it("returns null safely on empty or malformed bytes", () => {
    expect(parseMp4DurationMs(new Uint8Array())).toBeNull();
    expect(parseMp4DurationMs(new Uint8Array([0, 0, 0, 2, 0x6d, 0x6f, 0x6f, 0x76]))).toBeNull();
  });

  it("uses measured file duration when recorder durationMillis is 0 and never invents wall-clock duration", () => {
    expect(
      resolveRecordedDurationMs({
        recorderDurationMs: 12_345,
        measuredFileDurationMs: 4_200,
      }),
    ).toBe(12_345);
    expect(
      resolveRecordedDurationMs({
        recorderDurationMs: 0,
        measuredFileDurationMs: 4_200,
      }),
    ).toBe(4_200);
    expect(
      resolveRecordedDurationMs({
        recorderDurationMs: 0,
        measuredFileDurationMs: null,
      }),
    ).toBe(0);
  });
});
