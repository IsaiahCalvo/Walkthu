/** The largest page of this shape that fits the box, leaving `gap` on every side. */
export function fitPage(box: { width: number; height: number }, aspect: number, gap = 0) {
  const width = Math.max(box.width - gap * 2, 1);
  const height = Math.max(box.height - gap * 2, 1);
  if (width / height > aspect) return { width: Math.round(height * aspect), height: Math.round(height) };
  return { width: Math.round(width), height: Math.round(width / aspect) };
}

/**
 * Where a dragged node lands, as a share of the page (0 to 1). `start` is the
 * node's spot in percent of the page; `dx`/`dy` are the finger's travel in
 * screen points at pinch `zoom`. A drop past an edge stays on the page.
 */
export function dropSpot(
  start: { x: number; y: number },
  page: { width: number; height: number },
  travel: { dx: number; dy: number },
  zoom = 1,
) {
  const scale = zoom > 0 ? zoom : 1;
  const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
  return {
    xPct: clamp(start.x / 100 + travel.dx / scale / page.width),
    yPct: clamp(start.y / 100 + travel.dy / scale / page.height),
  };
}
