import { expect, it } from "vitest";

import { MAX_UPLOAD_BYTES, RECORDING_BITS_PER_SECOND, recordingRoom } from "./upload-limits";

const hoursThatFit = (bitsPerSecond: number) => (MAX_UPLOAD_BYTES * 8) / bitsPerSecond / 3600;

it("fits a long walk in one file at Standard, and most of an hour at High", () => {
  expect(hoursThatFit(RECORDING_BITS_PER_SECOND.low)).toBeGreaterThan(3);
  expect(hoursThatFit(RECORDING_BITS_PER_SECOND.std)).toBeGreaterThan(1.75);
  expect(hoursThatFit(RECORDING_BITS_PER_SECOND.high)).toBeGreaterThan(0.75);
});

it("warns ten minutes before a recording fills its file, at every quality", () => {
  for (const rate of Object.values(RECORDING_BITS_PER_SECOND)) {
    const bytesAt = (minutesLeft: number) => MAX_UPLOAD_BYTES - 512 * 1024 - (minutesLeft * 60 * rate) / 8;
    expect(recordingRoom(0, rate)).toBe("ok");
    expect(recordingRoom(bytesAt(11), rate)).toBe("ok");
    expect(recordingRoom(bytesAt(9), rate)).toBe("nearly-full");
    expect(recordingRoom(bytesAt(0), rate)).toBe("full");
  }
});
