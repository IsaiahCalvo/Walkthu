/** Survey's page glide (utils/pageScrollGlide.js PAGE_GLIDE_MS): 250ms, easing out. */
export const PAGE_GLIDE_MS = 250;

/**
 * Which way a page move glides: 1 when the new page is later (it comes up
 * from below, as Survey's pages scroll Down), -1 when it is earlier, 0 when
 * there is no move to show. However far the jump, the glide is one screen:
 * Survey jumps to one screen short of a far page and glides the last screen.
 */
export function pageGlideDirection(from: number, to: number): 1 | -1 | 0 {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return 0;
  return to > from ? 1 : -1;
}


/** A CSS cubic-bezier timing curve as a function of time (0 to 1). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  return (t: number) => {
    if (!(t > 0)) return 0;
    if (t >= 1) return 1;
    // x(s) rises from 0 to 1: find the s where it reaches t.
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 40; i += 1) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < t) lo = mid; else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}
/** The suite's ease out, cubic-bezier(0.33, 1, 0.68, 1). */
export const pageGlideEase = cubicBezier(0.33, 1, 0.68, 1);

/** One page's move during a glide, in px down the screen. */
export type GlideLayer = { key: string; from: number; to: number };
/** The pages leaving and where the new page comes in from; every layer ends where `to` says, the new page at 0. */
export type PageGlidePath = { leaving: GlideLayer[]; incomingFrom: number };

/** A glide that starts at rest: the page you leave goes one screen out, the new one comes one screen in. */
export function freshGlide(leavingKey: string, direction: 1 | -1, height: number): PageGlidePath {
  return { leaving: [{ key: leavingKey, from: 0, to: -direction * height }], incomingFrom: direction * height };
}

/**
 * A second page move while the first still glides carries on from where the
 * pages are, as Survey's scroll does: every page on screen keeps its place,
 * the new page comes in right beside the one that was coming in, and they all
 * glide together until the new one is in place. Nothing jumps back. A page
 * that stays out of view all the way is dropped; going back to a page still
 * leaving brings it back from where it is.
 */
export function carryOnGlide(previous: PageGlidePath, previousKey: string, eased: number,
  nextKey: string, direction: 1 | -1, height: number): PageGlidePath {
  const e = Math.min(1, Math.max(0, eased));
  const at = previous.incomingFrom * (1 - e);
  const shift = -(at + direction * height);
  const shown = [...previous.leaving.map(layer => ({ key: layer.key, at: layer.from + (layer.to - layer.from) * e })),
    { key: previousKey, at }];
  const leaving = shown
    .filter(layer => layer.key !== nextKey)
    .map(layer => ({ key: layer.key, from: layer.at, to: layer.at + shift }))
    .filter(layer => Math.abs(layer.from) < height || Math.abs(layer.to) < height || Math.sign(layer.from) !== Math.sign(layer.to));
  return { leaving, incomingFrom: at + direction * height };
}
