import { snapRotationDegrees as surveySnapRotationDegrees } from "@/vendor/survey-viewer/src/utils/snapGuides.js";

export function turnPoint(
  point: { x: number; y: number },
  center: { x: number; y: number },
  angle: number,
) {
  const radians = (angle * Math.PI) / 180;
  const cos = Math.cos(radians),
    sin = Math.sin(radians);
  const x = point.x - center.x,
    y = point.y - center.y;
  return { x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos };
}

/** Survey's rotation feel: whole degrees, a right-angle magnet, Shift steps of the Settings snap angle, Alt free. */
export function snapRotationDegrees(angle: number, shift = false, free = false, magnet = true) {
  return surveySnapRotationDegrees(angle, { shift, free, magnet });
}
