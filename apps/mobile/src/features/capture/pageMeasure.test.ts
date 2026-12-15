import { expect, it } from "vitest";
import { measurePage } from "./pageMeasure";
import { markPoint } from "./marks";

const box = [markPoint(0.1, 0.1), markPoint(0.6, 0.1), markPoint(0.6, 0.6), markPoint(0.1, 0.6)];

it.each([0.25, 1, 8])("calibrates a 2:1 landscape page at %sx zoom", zoom => {
  const aspect = 500 * zoom / (1000 * zoom);
  const scale = 10 / measurePage("Page scale", box.slice(0, 2), aspect)!;
  expect(measurePage("Length", box.slice(1, 3), aspect, scale)).toBeCloseTo(5);
  expect(measurePage("Length", [box[0]!, box[2]!], aspect, scale)).toBeCloseTo(Math.hypot(10, 5));
  expect(measurePage("Perimeter", box, aspect, scale)).toBeCloseTo(30);
  expect(measurePage("Area", box, aspect, scale)).toBeCloseTo(50);
  expect(measurePage("Area", box.slice().reverse(), aspect, scale)).toBeCloseTo(50);
});

it("withholds invalid or incomplete measurements", () => {
  expect(measurePage("Page scale", [box[0]!, box[0]!], 1)).toBeNull();
  expect(measurePage("Area", box.slice(0, 2), 1)).toBeNull();
  expect(measurePage("Length", box.slice(0, 2), 0)).toBeNull();
  expect(measurePage("Perimeter", box, 1, Infinity)).toBeNull();
});
