import { describe, expect, it } from "vitest";
import { jpegDimensions } from "./pdf-preview-validation";

describe("jpegDimensions", () => {
  it("reads dimensions from a baseline JPEG SOF marker", () => {
    const bytes = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b,
      0x08, 0x06, 0x30, 0x04, 0xc8, 0x03, 0x01, 0x11, 0x00, 0xff, 0xd9,
    ]);

    expect(jpegDimensions(bytes)).toEqual({ width: 1224, height: 1584 });
  });

  it("rejects bytes without a valid JPEG frame", () => {
    expect(jpegDimensions(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBeNull();
  });
});
