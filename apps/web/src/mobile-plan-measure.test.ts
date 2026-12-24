import { expect, it } from "vitest";
import { normalizeAnnotationStroke } from "./lib/annotation-mutation";
import { strokeMeasureMark } from "./components/viewer/stroke-layer/measure-tool";
import { measureReading } from "./lib/measure/survey-measure";
import { calibratedScale, measurementLabel, measurementStroke } from "../../mobile/src/features/capture/pageMeasure";

it.each(["Length", "Area", "Perimeter"] as const)("accepts mobile %s with the same units and label on web", mode => {
  const size = { width: 1200, height: 600 };
  const corners = [{ xPct: .1, yPct: .1 }, { xPct: .4, yPct: .1 }, { xPct: .4, yPct: .6 }];
  const scale = calibratedScale(corners.slice(0, 2), size, 20, "ft")!;
  expect(scale.ptPerUnit).toBeCloseTo(18);
  const stroke = measurementStroke(mode, mode === "Length" ? corners.slice(0, 2) : corners, scale)!;
  const normalized = normalizeAnnotationStroke(stroke);
  expect(normalized.ok).toBe(true);
  if (!normalized.ok) throw new Error("Invalid mobile measurement");
  expect(normalized.value.measure).toEqual(stroke.measure);
  const web = measureReading(strokeMeasureMark(normalized.value, normalized.value.points, size, 1)!);
  expect(measurementLabel(stroke, size)?.text).toBe(web?.text);
  if (mode === "Length") expect(web?.text).toBe("20' 0\"");
});
