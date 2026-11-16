type ScreenTransform = { a: number; b: number; c: number; d: number; e: number; f: number };

export function svgScreenTransform(svg: SVGSVGElement): ScreenTransform | null {
  const matrix = svg.getScreenCTM?.();
  if (!matrix) return null;
  const { a, b, c, d, e, f } = matrix;
  if (![a, b, c, d, e, f].every(Number.isFinite)) return null;
  const result = { a, b, c, d, e, f };
  const rect = svg.getBoundingClientRect?.();
  const box = svg.viewBox?.baseVal;
  const width = box?.width || svg.clientWidth;
  const height = box?.height || svg.clientHeight;
  if (!rect || !width || !height || !rect.width || !rect.height) return result;
  const projectedWidth = Math.abs(a * width) + Math.abs(c * height);
  const projectedHeight = Math.abs(b * width) + Math.abs(d * height);
  if (!projectedWidth || !projectedHeight) return result;
  const sx = rect.width / projectedWidth, sy = rect.height / projectedHeight;
  if (Math.abs(sx - 1) < .001 && Math.abs(sy - 1) < .001) return result;
  // Safari can omit ancestor CSS zoom from the SVG matrix. Match the painted
  // bounds while retaining the matrix's rotation, reflection and axis skew.
  result.a *= sx; result.c *= sx; result.b *= sy; result.d *= sy;
  const x = box?.x || 0, y = box?.y || 0;
  result.e = rect.left - result.a * x - result.c * y - Math.min(0, result.a * width) - Math.min(0, result.c * height);
  result.f = rect.top - result.b * x - result.d * y - Math.min(0, result.b * width) - Math.min(0, result.d * height);
  return result;
}
