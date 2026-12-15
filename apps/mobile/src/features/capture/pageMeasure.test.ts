import { expect, it } from "vitest";
import { measurePage, measurementLabel, measurementStroke } from "./pageMeasure";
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


it("shares the web angle format without requiring a calibration", () => {
  const points = box.slice(0, 3);
  expect(measurePage("Angle", points, .5)).toBe(90);
  const stroke = measurementStroke("Angle", points)!;
  expect(stroke.measure).toEqual({ kind: "angle" });
  expect(measurementLabel(stroke, { width: 600, height: 300 })?.text).toBe("90.0°");
  expect(measurementStroke("Angle", [points[0]!, ...points.slice(0,2)])).toBeNull();
  expect(measurementStroke("Angle", box)).toBeNull();
});

it("leaves the final leg of a measured polyline open and saves the web length type", () => {
  const scale = { ptPerUnit: 30, unit: "m" as const, label: "1 m" };
  expect(measurePage("Polylength", box, .5, 20)).toBeCloseTo(25);
  expect(measurementStroke("Polylength", box)).toBeNull();
  const stroke = measurementStroke("Polylength", box, scale)!;
  expect(stroke.shape?.kind).toBe("polyline");
  expect(measurementLabel(stroke, { width: 600, height: 300 })?.text).toBe("25.00 m");
});
