import { describe, expect, it } from "vitest";
import { erode, erodeRadius, thickenThinLines } from "./mobile-plan-thin-lines";

// A white picture with one black pixel, as RGBA.
function dot(width: number, height: number, x: number, y: number, ink = 0) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const i = (y * width + x) * 4;
  data[i] = data[i + 1] = data[i + 2] = ink;
  return data;
}
const greys = (data: Uint8ClampedArray, width: number) =>
  Array.from({ length: data.length / 4 / width }, (_, y) =>
    Array.from({ length: width }, (_, x) => data[(y * width + x) * 4]));

describe("the PDF host's Thin PDF lines (Survey's erode)", () => {
  it("grows dark ink one pixel each way per step, alpha untouched", () => {
    const data = dot(5, 5, 2, 2);
    erode(data, 5, 5, 1);
    expect(greys(data, 5)).toEqual([
      [255, 255, 255, 255, 255],
      [255, 0, 0, 0, 255],
      [255, 0, 0, 0, 255],
      [255, 0, 0, 0, 255],
      [255, 255, 255, 255, 255],
    ]);
    expect(data.filter((_, i) => i % 4 === 3).every(alpha => alpha === 255)).toBe(true);
    const twice = erode(dot(5, 5, 2, 2), 5, 5, 2);
    expect(greys(twice, 5).flat().every(value => value === 0)).toBe(true);
  });

  it("keeps each colour channel's own darkest neighbour", () => {
    const data = new Uint8ClampedArray([255, 0, 255, 255, 0, 255, 255, 255]);
    erode(data, 2, 1, 1);
    expect(Array.from(data)).toEqual([0, 0, 255, 255, 0, 0, 255, 255]);
  });

  it("draws Off as it is, Medium one pixel, and Thin and Thick half way, as Survey mixes them", () => {
    const off = thickenThinLines(dot(5, 1, 2, 0), 5, 1, "off");
    expect(greys(off, 5)).toEqual([[255, 255, 0, 255, 255]]);
    expect(greys(thickenThinLines(dot(5, 1, 2, 0), 5, 1, "medium"), 5)).toEqual([[255, 0, 0, 0, 255]]);
    // Thin: half of one pixel more over the page as drawn.
    expect(greys(thickenThinLines(dot(5, 1, 2, 0), 5, 1, "thin"), 5)).toEqual([[255, 128, 0, 128, 255]]);
    // Thick: half of two pixels over one.
    expect(greys(thickenThinLines(dot(7, 1, 3, 0), 7, 1, "thick"), 7)).toEqual([[255, 128, 0, 0, 0, 128, 255]]);
    expect(greys(thickenThinLines(dot(5, 1, 2, 0), 5, 1, "bold"), 5)).toEqual([[255, 255, 0, 255, 255]]);
  });

  it("sizes the erode in device pixels, fractional where the picture is coarser than the screen", () => {
    expect(erodeRadius(0, 1)).toBe(0);
    expect(erodeRadius(1, 1)).toBe(1);
    expect(erodeRadius(1, 0.4)).toBeCloseTo(0.4);
    expect(erodeRadius(2, 0.75)).toBeCloseTo(1.5);
    expect(erodeRadius(1, 2)).toBe(2);
    expect(erodeRadius(1, 0.98)).toBe(1);
    expect(erodeRadius(1, Number.NaN)).toBe(1);
  });

  // Review (KAL-951): a capped crop (fewer picture pixels than device pixels)
  // used to round Survey's one device pixel up to one picture pixel, which on
  // screen is more than one device pixel, so lines came out thicker.
  it("blends whole erodes for a fractional radius, matching Survey's one device pixel on a capped crop", () => {
    // Half a picture pixel per device pixel: Medium (1 device pixel) is half of a 1-pixel erode.
    expect(greys(thickenThinLines(dot(5, 1, 2, 0), 5, 1, "medium", 0.5), 5)).toEqual([[255, 128, 0, 128, 255]]);
    // Thin at that scale: a quarter.
    expect(greys(thickenThinLines(dot(5, 1, 2, 0), 5, 1, "thin", 0.5), 5)).toEqual([[255, 191, 0, 191, 255]]);
    // Thick: half of 0.5 and half of 1 picture pixels, so 0.75 of one pixel.
    expect(greys(thickenThinLines(dot(5, 1, 2, 0), 5, 1, "thick", 0.5), 5)).toEqual([[255, 64, 0, 64, 255]]);
    // Never darker than Survey's full-size erode would be.
    const full = greys(thickenThinLines(dot(5, 1, 2, 0), 5, 1, "medium", 1), 5)[0]!;
    const coarse = greys(thickenThinLines(dot(5, 1, 2, 0), 5, 1, "medium", 0.3), 5)[0]!;
    coarse.forEach((value, x) => expect(value).toBeGreaterThanOrEqual(full[x]!));
  });
});
