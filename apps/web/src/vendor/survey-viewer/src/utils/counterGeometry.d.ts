type Point = { x: number; y: number };
/** The pin's outline (a circle with a tail) and its number's size, in page units. */
export function getCounterRenderGeometry(
  bodyX: number,
  bodyY: number,
  radius: number,
  pointerAngleDeg: number,
  displayNumber?: number,
): { pathD: string; fontSize: number; center: Point; radius: number; tip: Point; tangent1: Point; tangent2: Point };
/** Where a pin sits in its size box: the box's angle is the pin's plus 90, 2r wide and 2.5r tall. */
export function placeCounterInResizeBox(box: {
  centerX: number;
  centerY: number;
  radius: number;
  boxAngleDeg: number;
  pointerAngle: number;
  flipY: boolean;
}): { left: number; top: number; pointerAngle: number };
