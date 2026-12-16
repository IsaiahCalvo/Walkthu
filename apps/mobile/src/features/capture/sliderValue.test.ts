import { expect, it } from "vitest";
import { sliderValue } from "./sliderValue";

it("maps a touch along the track to a value, snapped and held to the range", () => {
  expect(sliderValue(50, 100, 0, 1)).toBe(0.5);
  expect(sliderValue(-10, 100, 0, 1)).toBe(0);
  expect(sliderValue(130, 100, 0, 1)).toBe(1);
  expect(sliderValue(33, 100, 0, 100, 5)).toBe(35);
  expect(sliderValue(10, 0, 2, 9)).toBe(2);
});
