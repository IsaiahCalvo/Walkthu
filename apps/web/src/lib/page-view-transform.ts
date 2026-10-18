// Survey turns the PDF, then mirrors the displayed page.
// Keep editing in the original page coordinates while the whole page moves.
export type PageViewTransform = {
  rotation?: 90 | 180 | 270;
  mirrorH?: true;
  mirrorV?: true;
};
type Point = { x: number; y: number };
export function pageViewPoint(
  point: Point,
  view: PageViewTransform = {},
): Point {
  let { x, y } = point;
  switch (view.rotation) {
    case 90:
      [x, y] = [1 - y, x];
      break;
    case 180:
      [x, y] = [1 - x, 1 - y];
      break;
    case 270:
      [x, y] = [y, 1 - x];
      break;
  }
  return { x: view.mirrorH ? 1 - x : x, y: view.mirrorV ? 1 - y : y };
}
export function inversePageViewPoint(
  point: Point,
  view: PageViewTransform = {},
): Point {
  let x = view.mirrorH ? 1 - point.x : point.x,
    y = view.mirrorV ? 1 - point.y : point.y;
  switch (view.rotation) {
    case 90:
      [x, y] = [y, 1 - x];
      break;
    case 180:
      [x, y] = [1 - x, 1 - y];
      break;
    case 270:
      [x, y] = [1 - y, x];
      break;
  }
  return { x, y };
}
export function pageViewSize(
  width: number,
  height: number,
  view: PageViewTransform = {},
) {
  return view.rotation === 90 || view.rotation === 270
    ? { width: height, height: width }
    : { width, height };
}
export function pageViewMatrix(
  width: number,
  height: number,
  view: PageViewTransform = {},
) {
  const size = pageViewSize(width, height, view);
  const origin = pageViewPoint({ x: 0, y: 0 }, view);
  const right = pageViewPoint({ x: 1, y: 0 }, view);
  const bottom = pageViewPoint({ x: 0, y: 1 }, view);
  return [
    ((right.x - origin.x) * size.width) / width,
    ((right.y - origin.y) * size.height) / width,
    ((bottom.x - origin.x) * size.width) / height,
    ((bottom.y - origin.y) * size.height) / height,
    origin.x * size.width,
    origin.y * size.height,
  ];
}
export function pageViewFromElement(element: HTMLElement): PageViewTransform {
  const rotation = Number(element.dataset.viewRotation);
  return {
    ...(rotation === 90 || rotation === 180 || rotation === 270
      ? { rotation }
      : {}),
    ...(element.dataset.mirrorH === "true" ? { mirrorH: true as const } : {}),
    ...(element.dataset.mirrorV === "true" ? { mirrorV: true as const } : {}),
  };
}
export function inversePageViewDelta(
  dx: number,
  dy: number,
  view: PageViewTransform = {},
) {
  const start = inversePageViewPoint({ x: 0, y: 0 }, view),
    end = inversePageViewPoint({ x: dx, y: dy }, view);
  return { x: end.x - start.x, y: end.y - start.y };
}
