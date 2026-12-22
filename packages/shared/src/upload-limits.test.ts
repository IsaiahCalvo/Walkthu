import { expect, it } from "vitest";

import { MAX_UPLOAD_BYTES, RECORDING_BITS_PER_SECOND } from "./upload-limits";

const hoursThatFit = (bitsPerSecond: number) => (MAX_UPLOAD_BYTES * 8) / bitsPerSecond / 3600;

it("fits a long walk's recording in one file", () => {
  expect(hoursThatFit(RECORDING_BITS_PER_SECOND.low)).toBeGreaterThan(3);
  expect(hoursThatFit(RECORDING_BITS_PER_SECOND.std)).toBeGreaterThan(2.75);
  expect(hoursThatFit(RECORDING_BITS_PER_SECOND.high)).toBeGreaterThan(1.75);
});
