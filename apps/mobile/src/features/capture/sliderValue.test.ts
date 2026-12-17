import { describe, expect, it } from "vitest";
import { sliderValue, trackX } from "./sliderValue";

it("maps a touch along the track to a value, snapped and held to the range", () => {
  expect(sliderValue(50, 100, 0, 1)).toBe(0.5);
  expect(sliderValue(-10, 100, 0, 1)).toBe(0);
  expect(sliderValue(130, 100, 0, 1)).toBe(1);
  expect(sliderValue(33, 100, 0, 100, 5)).toBe(35);
  expect(sliderValue(10, 0, 2, 9)).toBe(2);
});

describe("trackX", () => {
  it("measures from the slider's own left edge, wherever the finger lands", () => {
    // A slider at x=40: its track starts at 54. A touch at 154 is 100 along,
    // whether it landed on the padding, the track or a hue strip child.
    expect(trackX(154, 40)).toBe(100);
    expect(sliderValue(trackX(154, 40), 200, 0, 360)).toBe(180);
  });
});
