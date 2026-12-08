import { expect, it } from "vitest";
import { numberRepeatedLabels } from "./multi-device-recording";

// #914: two devices of the same kind on one walk read the same.
it("numbers labels that repeat, in order, and leaves the rest", () => {
  expect(
    numberRepeatedLabels(["Safari on iPhone", "Chrome on Mac", "Safari on iPhone"]),
  ).toEqual(["Safari on iPhone 1", "Chrome on Mac", "Safari on iPhone 2"]);
  expect(numberRepeatedLabels(["Safari on iPhone", "Safari on iPad"])).toEqual([
    "Safari on iPhone",
    "Safari on iPad",
  ]);
  expect(numberRepeatedLabels([])).toEqual([]);
});
