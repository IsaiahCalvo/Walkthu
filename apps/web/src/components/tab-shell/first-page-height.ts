/**
 * How tall a walk's first page is, in points, as this device last laid it out.
 * The picture that stands in while a walk opens only knows the page's shape,
 * and the engine keeps 16pt over and under a page: with the height known the
 * picture stands on the page to the pixel, and nothing jumps as it hands over.
 */
const KEY = "walkthrough.firstPageHeight.v1";
const KEPT = 300;
/** The engine's room over and under a fitted page (PdfjsViewerContainer). */
const ROOM_PT = 16;

function readAll(): Array<[string, number]> {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((row): row is [string, number] => Array.isArray(row) && typeof row[0] === "string" && row[1] > 0)
      : [];
  } catch {
    return [];
  }
}

export function rememberFirstPage(walkthroughId: string, pageHeight: number, areaHeight: number) {
  const room = areaHeight - pageHeight;
  if (!(pageHeight > 0) || !(room > 0)) return;
  const height = Math.round((pageHeight * 2 * ROOM_PT) / room);
  const rows = readAll();
  if (rows[0]?.[0] === walkthroughId && rows[0][1] === height) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(
      [[walkthroughId, height], ...rows.filter(([id]) => id !== walkthroughId)].slice(0, KEPT),
    ));
  } catch {
    // A cache only: without it the picture goes by the page's shape.
  }
}

/** The room over the page as a part of the height it fits in. */
export function firstPageGap(walkthroughId: string | undefined, shape: number): number {
  const known = walkthroughId ? readAll().find(([id]) => id === walkthroughId)?.[1] : undefined;
  if (known) return ROOM_PT / (known + 2 * ROOM_PT);
  const long = shape < 1 ? 1 / shape : shape;
  const near = (other: number) => Math.abs(long - other) < 0.01;
  // Letter and A4 are small, so the room is large. 11 by 17 has the shape of
  // the large 22 by 34, so it takes the middle. Drawing sheets have next to none.
  if (near(11 / 8.5) || near(Math.SQRT2)) return 0.025;
  return near(17 / 11) ? 0.015 : 0.009;
}
