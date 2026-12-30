import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import {
  fitPixels,
  imageBytes,
  imageFileToStrokeImage,
  imageMatrix,
  imageStroke,
  isStrokeImage,
  landingSize,
  INSERTED_IMAGE_MAX_CHARS,
} from "./inserted-image";
import { JPEG_SRC, PNG_SRC } from "./inserted-image.test-helper";


describe("inserted images", () => {
  it("shrinks big pictures and lands them at their own size, capped", () => {
    expect(fitPixels(4000, 2000)).toEqual({ width: 1600, height: 800 });
    expect(fitPixels(100, 50)).toEqual({ width: 100, height: 50 });
    expect(landingSize(200, 100)).toEqual({ width: 150, height: 75 });
    expect(landingSize(1600, 800)).toEqual({ width: 240, height: 120 });
  });

  it("builds a rect mark centred on the spot and kept on the page", () => {
    const stroke = imageStroke({
      image: { src: PNG_SRC, width: 400, height: 200 },
      center: { xPct: 0.99, yPct: 0.5 },
      pageSizePt: { width: 600, height: 400 },
    })!;
    // 240 x 120 pt on a 600 x 400 pt page, pushed back inside the right edge.
    expect(stroke.points[0]).toEqual({ xPct: 0.6, yPct: 0.35 });
    expect(stroke.points[2]!.xPct).toBeCloseTo(1);
    expect(stroke.points[2]!.yPct).toBeCloseTo(0.65);
    expect(stroke.shape).toEqual({ kind: "rect" });
    const saved = normalizeAnnotationStroke(stroke);
    expect(saved.ok && saved.value.image).toEqual(stroke.image);
    // A small page caps it at 60 % of either side.
    const small = imageStroke({
      image: { src: PNG_SRC, width: 400, height: 400 },
      center: { xPct: 0.5, yPct: 0.5 },
      pageSizePt: { width: 100, height: 100 },
    })!;
    expect(small.points[1]!.xPct - small.points[0]!.xPct).toBeCloseTo(0.6);
  });

  it("checks pictures strictly", () => {
    expect(isStrokeImage({ src: PNG_SRC, width: 2, height: 2 })).toBe(true);
    expect(isStrokeImage({ src: JPEG_SRC, width: 4, height: 2 })).toBe(true);
    expect(isStrokeImage({ src: "data:image/svg+xml;base64,PHN2Zz4=", width: 2, height: 2 })).toBe(false);
    expect(isStrokeImage({ src: PNG_SRC, width: 0, height: 2 })).toBe(false);
    expect(isStrokeImage({ src: PNG_SRC, width: 2, height: 2, x: 1 })).toBe(false);
    expect(
      isStrokeImage({ src: `data:image/png;base64,${"A".repeat(INSERTED_IMAGE_MAX_CHARS)}`, width: 2, height: 2 }),
    ).toBe(false);
  });

  it("refuses a picture on anything but a plain rect", () => {
    const stroke = imageStroke({
      image: { src: PNG_SRC, width: 2, height: 2 },
      center: { xPct: 0.5, yPct: 0.5 },
      pageSizePt: { width: 600, height: 400 },
    })!;
    expect(normalizeAnnotationStroke({ ...stroke, shape: { kind: "ellipse" } }).ok).toBe(false);
    expect(normalizeAnnotationStroke({ ...stroke, shape: undefined }).ok).toBe(false);
    expect(
      normalizeAnnotationStroke({ ...stroke, text: { kind: "text", value: "x", fontSizePx: 12 } }).ok,
    ).toBe(false);
  });

  it("maps a unit picture onto the ring, turned or not", () => {
    const ring = [
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.3, yPct: 0.2 },
      { xPct: 0.3, yPct: 0.4 },
      { xPct: 0.1, yPct: 0.4 },
      { xPct: 0.1, yPct: 0.2 },
    ];
    expect(imageMatrix(ring, 100, 50)).toBe("matrix(20 0 0 10 10 10)");
    expect(imageMatrix([ring[0]!, ring[0]!, ring[0]!, ring[0]!], 100, 50)).toBeNull();
  });

  it("reads the bytes back for export", () => {
    const png = imageBytes(PNG_SRC)!;
    expect(png.kind).toBe("png");
    expect([...png.bytes.slice(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
    expect(imageBytes(JPEG_SRC)!.kind).toBe("jpeg");
    expect(imageBytes("nope")).toBeNull();
  });
});

describe("a photo that is cut short", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is refused, not placed with its missing part white", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("The source image could not be decoded.")));
    // The <img> reader takes what is there; it must not be asked.
    const image = vi.fn();
    vi.stubGlobal("Image", image);
    const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16])], { type: "image/jpeg" });
    await expect(imageFileToStrokeImage(photo)).rejects.toThrow("could not be decoded");
    expect(image).not.toHaveBeenCalled();
  });
});
