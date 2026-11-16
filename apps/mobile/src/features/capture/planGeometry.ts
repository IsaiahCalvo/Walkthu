/** The largest page of this shape that fits the box, leaving `gap` on every side. */
export function fitPage(box: { width: number; height: number }, aspect: number, gap = 0) {
  const width = Math.max(box.width - gap * 2, 1);
  const height = Math.max(box.height - gap * 2, 1);
  if (width / height > aspect) return { width: Math.round(height * aspect), height: Math.round(height) };
  return { width: Math.round(width), height: Math.round(width / aspect) };
}
