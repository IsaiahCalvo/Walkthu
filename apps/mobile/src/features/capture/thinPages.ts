import type { ThinLinesLevel } from "./pageLook";

/**
 * Thin PDF lines on the pages around the one in use (KAL-951). Survey
 * thickens every page it draws; the phone's PDF host draws thickened pictures
 * one at a time, so it draws the page in use and the page either side of it
 * (the ones a scroll lands on next), each whole at its fit width on this
 * screen. Further pages keep their saved picture: each extra page is one more
 * screen-sized picture held in memory beside the saved one.
 */

type Request = { pageIndex: number; sourceIndex: number; pixels: number; stamp: string; aspect: number };
type Picture = Request & { level: ThinLinesLevel };
type Page = { pageIndex: number; sourcePageIndex?: number | null; rotation?: number | null; blank?: boolean };
type Image = { key: string; uri: string | null; width: number; height: number };

/** Column indexes to draw thickened, nearest first: the page in use, the next, the one before. */
export function thinPageOrder(active: number, shown: readonly number[]) {
  return [active, active + 1, active - 1].filter(index => index >= 0 && shown.includes(index));
}

/** What the host should draw for those pages, leaving out any already drawn at this level and size. */
export function thinPageRequests({ active, shown, pages, images, pageWidth, heights, density, level, have }: {
  active: number; shown: readonly number[]; pages: readonly Page[]; images: Readonly<Record<number, Image | undefined>>;
  pageWidth: number; heights: readonly number[]; density: number; level: ThinLinesLevel;
  have: Readonly<Record<number, Picture | undefined>>;
}): Request[] {
  if (level === "off") return [];
  const out: Request[] = [];
  for (const index of thinPageOrder(active, shown)) {
    const page = pages[index];
    const image = page && images[page.pageIndex];
    const height = heights[index] ?? 0;
    if (!page || page.blank || !image?.uri || !(image.width > 0 && image.height > 0) || !(pageWidth > 0 && height > 0)) continue;
    // The page's own width before its turn: a turned page stands on its side.
    const turned = page.rotation === 90 || page.rotation === 270;
    const pixels = Math.ceil((turned ? height : pageWidth) * density);
    const request = { pageIndex: page.pageIndex, sourceIndex: page.sourcePageIndex ?? page.pageIndex, pixels,
      stamp: image.key, aspect: image.width / image.height };
    const drawn = have[page.pageIndex];
    if (drawn && drawn.level === level && drawn.pixels === pixels && drawn.stamp === request.stamp) continue;
    out.push(request);
  }
  return out;
}

/** The pictures to keep: only those of pages still in the order, so memory stays at three pages. */
export function keptThinPictures<T extends Picture>(have: Readonly<Record<number, T>>, pages: readonly number[]) {
  const keep = new Set(pages);
  const entries = Object.entries(have).filter(([page]) => keep.has(Number(page)));
  return entries.length === Object.keys(have).length ? have : Object.fromEntries(entries) as Record<number, T>;
}
